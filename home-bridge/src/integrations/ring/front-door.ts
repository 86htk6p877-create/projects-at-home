/**
 * @file front-door.ts
 * @brief Translate the privately configured Ring contact into front door events.
 *
 * Responsibilities
 * - Select one contact by persistent ID and forward confirmed openings.
 *
 * Design considerations
 * - Neither discovery order nor an initial snapshot establishes an opening.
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

/** Keep the selected sensor subscribed until the receiver stops. */
export async function monitorFrontDoor(
    onOpen: () => void,
    stopped: Promise<void>,
    setChime?: (device: Chime | undefined) => void
): Promise<void> {
    const id = await loadSensorId();
    if (!id) {
        log("Door suppression disabled: no sensor configured");
        return;
    }
    await withRingSession((api, deadline) => withContacts(api, deadline, async (_, contacts) => {
        const matches = contacts.filter(contact => contact.zid === id);
        if (matches.length !== 1) throw new Error("Front door sensor unavailable");

        let previous: ContactState | undefined;
        log("Front door monitor connected");
        const watching = watchContacts(matches, ({ state }) => {
            if (previous === "closed" && state === "open") onOpen();
            previous = state;
        }, stopped);
        try {
            setChime?.({ ring: () => withDeadline(timeout => playChime(api, timeout)) });
            await watching;
        } finally {
            setChime?.(undefined);
        }
    }));
}
