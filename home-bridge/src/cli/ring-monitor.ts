/**
 * @file ring-monitor.ts
 * @brief Print private contact snapshots and transitions until interrupted.
 *
 * Responsibilities
 * - Hold the Ring session open and flush token changes on shutdown.
 *
 * Design considerations
 * - Times reflect receipt on the Pi. The discovery deadline applies only at startup.
 *
 * Dependencies
 * - Node.js process signals, Ring session and contact monitor.
 */

import { withContacts } from "../integrations/ring/discovery.js";
import { watchContacts, type ContactReading } from "../integrations/ring/monitor.js";
import { withRingSession } from "../integrations/ring/session.js";

/** Label readings without exposing the sensor name or account identifiers. */
function report({ number, state, initial }: ContactReading): void {
    const label = initial ? "Initial" : "Change";
    console.log(`${new Date().toISOString()} ${label} | Contact ${number}: ${state.toUpperCase()}`);
}

const controller = new AbortController();
const stopped = new Promise<void>(resolve => {
    controller.signal.addEventListener("abort", () => resolve(), { once: true });
});

/** Let the subscription and token storage finish before exiting. */
function stop(): void {
    controller.abort();
}

process.on("SIGINT", stop);
process.on("SIGTERM", stop);
try {
    await withRingSession((api, deadline) => withContacts(api, deadline, async (inventory, contacts) => {
        if (inventory.incomplete || !contacts.length) {
            console.error("Cannot monitor contacts. Check the Alarm connection with npm run ring:devices.");
            process.exitCode = 1;
            return;
        }
        console.log(`Monitoring ${contacts.length} contact sensors. Press Ctrl+C to stop.`);
        await watchContacts(contacts, report, stopped);
    }));
} catch {
    console.error("Contact monitoring failed. Check connectivity and saved credentials.");
    process.exitCode = 1;
} finally {
    process.off("SIGINT", stop);
    process.off("SIGTERM", stop);
}
