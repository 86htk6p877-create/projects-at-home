/**
 * @file front-door.ts
 * @brief Translate the privately configured Ring contact into front door events.
 *
 * Responsibilities
 * - Select one contact by persistent ID and forward known states.
 *
 * Design considerations
 * - Refresh an open or quiet contact and reconnect when readings stop.
 * - An absent mapping keeps the receiver usable without Ring credentials.
 *
 * Dependencies
 * - Node.js filesystem, Ring session, contact discovery and monitor.
 */

import type { RingDevice } from "ring-client-api";
import { recoverMonitor, RingSetupError } from "./recovery.js";
import { once } from "node:events";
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

const QUIET_CONTACT_MS = 120_000;
const READING_TIMEOUT_MS = 30_000;

interface DoorMonitor {
    signal: AbortSignal;
    ready: () => void;
    onState: (state: "open" | "closed") => void;
    setChime?: (device: Chime | undefined) => void;
    observe?: (state: ContactState) => void;
}

/** Revoke playback synchronously on loss, then unwind the entire session. */
async function followContact(contact: RingDevice, device: Chime, monitor: DoorMonitor): Promise<void> {
    const { signal, setChime, observe, onState, ready } = monitor;
    const end = new AbortController();
    let ended = false;
    let refresh: NodeJS.Timeout | undefined;
    let watchdog: NodeJS.Timeout | undefined;
    let awaitingReading = false;
    let confirmed = false;

    /** Ignore late messages from the old subscription during cleanup. */
    function finish(): void {
        if (ended) return;
        ended = true;
        setChime?.(undefined);
        end.abort();
    }

    /** Only a contact update confirms a refresh, even if sending succeeded. */
    async function refreshDoor(): Promise<void> {
        if (ended || awaitingReading) return;
        awaitingReading = true;
        clearTimeout(watchdog);
        watchdog = setTimeout(finish, READING_TIMEOUT_MS);
        try {
            if (process.env.TRACE_FRONT_DOOR === "1") log("Requesting Ring contact refresh");
            await contact.location.requestList("DeviceInfoDocGetList", contact.assetId);
        } catch {
            log("Ring contact refresh failed, retaining last door state");
            finish();
        }
    }

    signal.addEventListener("abort", finish, { once: true });
    const socket = contact.location.onConnected.subscribe(connected => {
        if (!connected) finish();
    });
    const hub = contact.location.onSessionInfo.subscribe(sessions => {
        if (sessions.some(s => s.assetUuid === contact.assetId && s.connectionStatus !== "online")) finish();
    });
    try {
        if (signal.aborted || contact.location.offlineAssets.includes(contact.assetId)) finish();
        if (!ended) {
            watchdog = setTimeout(finish, READING_TIMEOUT_MS);
            await watchContacts([contact], ({ state }) => {
                if (ended || state === "unknown") return;
                if (state === "closed") {
                    clearInterval(refresh);
                    refresh = undefined;
                } else {
                    refresh ??= setInterval(refreshDoor, DOOR_REFRESH_INTERVAL_MS);
                }
                onState(state);
                if (!confirmed) {
                    confirmed = true;
                    ready();
                    setChime?.(device);
                    log("Front door monitor connected");
                }
            }, once(end.signal, "abort").then(() => undefined), (state, previous) => {
                if (ended) return;
                observe?.(state);
                if (process.env.TRACE_FRONT_DOOR === "1") traceReading(state, previous);
                if (state === "unknown") {
                    finish();
                    return;
                }
                awaitingReading = false;
                clearTimeout(watchdog);
                watchdog = setTimeout(refreshDoor, QUIET_CONTACT_MS);
            });
        }
    } finally {
        finish();
        socket.unsubscribe();
        hub.unsubscribe();
        signal.removeEventListener("abort", finish);
        clearInterval(refresh);
        clearTimeout(watchdog);
    }
    if (!signal.aborted) throw new Error("Ring contact disconnected");
}

/** Bound discovery by both the session deadline and receiver shutdown. */
async function connect(id: string, monitor: DoorMonitor): Promise<void> {
    const { signal } = monitor;
    await withRingSession(async (api, deadline) => {
        signal.throwIfAborted();
        const cleanup = new AbortController();
        const cancelled = once(signal, "abort", { signal: cleanup.signal }).then((): never => {
            throw new Error("Receiver stopping");
        });
        try {
            await withContacts(api, Promise.race([deadline, cancelled]), async (inventory, contacts) => {
                signal.throwIfAborted();
                const matches = contacts.filter(contact => contact.zid === id);
                if (matches.length !== 1) {
                    if (inventory.incomplete) throw new Error("Ring discovery incomplete");
                    throw new RingSetupError("Front door sensor unavailable");
                }
                const device = { ring: () => withDeadline(timeout => playChime(api, timeout)) };
                await followContact(matches[0], device, monitor);
            });
        } finally {
            cleanup.abort();
        }
    });
}

/** Retry transient failures without opening a second Ring session. */
export async function monitorFrontDoor(
    onState: DoorMonitor["onState"],
    stopped: Promise<void>,
    setChime?: DoorMonitor["setChime"],
    observe?: DoorMonitor["observe"],
    retrying?: () => void
): Promise<void> {
    const id = await loadSensorId();
    if (!id) {
        log("Door suppression disabled: no sensor configured");
        return;
    }
    const shutdown = new AbortController();
    void stopped.then(() => shutdown.abort());
    await recoverMonitor(ready => connect(id, {
        signal: shutdown.signal, ready, onState, setChime, observe
    }), shutdown.signal, retrying);
}
