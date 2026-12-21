/**
 * @file front-door.ts
 * @brief Translate the privately configured Ring contact into front door events.
 *
 * Responsibilities
 * - Select one contact by persistent ID and forward known states.
 *
 * Design considerations
 * - Refresh the hub inventory while open to recover missed close updates.
 * - An absent mapping keeps the receiver usable without Ring credentials.
 *
 * Dependencies
 * - Node.js filesystem, Ring session, contact discovery and monitor.
 */

import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { withContacts, type ContactState } from "./discovery.js";
import { watchContacts } from "./monitor.js";
import { DOOR_REFRESH_INTERVAL_MS } from "../../config.js";
import type { Chime } from "../../core/controller.js";
import { playChime } from "./chime.js";
import { withDeadline, withRingSession } from "./session.js";
import { log } from "../../utils/logger.js";

/** Treat a missing file as opt-out. Reject malformed or blank identifiers. */
async function loadSensorId(): Promise<string | undefined> {
    const path = join(homedir(), ".config", "home-bridge", "devices.json");
    let config: unknown;
    try {
        config = JSON.parse(await readFile(path, "utf8"));
    } catch (error) {
        if (error instanceof Error && "code" in error && error.code === "ENOENT") return;
        throw error;
    }
    if (config && typeof config === "object" && "frontDoorSensor" in config &&
        typeof config.frontDoorSensor === "string" && config.frontDoorSensor.trim()) {
        return config.frontDoorSensor.trim();
    }
    throw new Error("Invalid front door mapping");
}

/** Trace only the mapped contact state, never the Ring device payload. */
function traceReading(state: ContactState, previous?: ContactState): void {
    const kind = previous === undefined ? "initial" : previous === state ? "duplicate" : "changed";
    log(`Ring contact received: ${state} (${kind})`);
}

/** Keep the selected sensor subscribed until the receiver stops. */
export async function monitorFrontDoor(
    onState: (state: "open" | "closed") => void,
    stopped: Promise<void>,
    setChime?: (device: Chime | undefined) => void,
    observe?: (state: ContactState) => void
): Promise<void> {
    const id = await loadSensorId();
    if (!id) {
        log("Door suppression disabled: no sensor configured");
        return;
    }
    await withRingSession((api, deadline) => withContacts(api, deadline, async (_, contacts) => {
        const matches = contacts.filter(contact => contact.zid === id);
        if (matches.length !== 1) throw new Error("Front door sensor unavailable");

        const contact = matches[0];
        let refresh: NodeJS.Timeout | undefined;
        let sending = false;

        // getDevices() can replay a cached list. A new list updates the same onData stream.
        async function refreshDoor(): Promise<void> {
            if (sending) return;
            sending = true;
            try {
                if (process.env.TRACE_FRONT_DOOR === "1") log("Requesting Ring contact refresh");
                await contact.location.requestList("DeviceInfoDocGetList", contact.assetId);
            } catch {
                log("Ring contact refresh failed, retaining last door state");
            } finally {
                sending = false;
            }
        }

        log("Front door monitor connected");
        const watching = watchContacts(matches, ({ state }) => {
            if (state === "unknown") return;
            if (state === "closed") {
                clearInterval(refresh);
                refresh = undefined;
            } else {
                refresh ??= setInterval(refreshDoor, DOOR_REFRESH_INTERVAL_MS);
            }
            onState(state);
        }, stopped, (state, previous) => {
            observe?.(state);
            if (process.env.TRACE_FRONT_DOOR === "1") traceReading(state, previous);
        });
        try {
            setChime?.({ ring: () => withDeadline(timeout => playChime(api, timeout)) });
            await watching;
        } finally {
            clearInterval(refresh);
            setChime?.(undefined);
        }
    }));
}
