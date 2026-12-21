/**
 * @file monitor.ts
 * @brief Observe contact state changes during a Ring diagnostic session.
 *
 * Responsibilities
 * - Separate initial snapshots from transitions and ignore unrelated updates.
 *
 * Design considerations
 * - Numbers are local to one run. Never forward names or device identifiers.
 *
 * Dependencies
 * - Ring contact streams and the shared discovery adapter.
 */

import type { RingDevice } from "ring-client-api";
import { contactState, type ContactState } from "./discovery.js";

export interface ContactReading {
    number: number;
    state: ContactState;
    initial: boolean;
}

/** Ring immediately supplies the current reading. Release every listener on exit. */
export async function watchContacts(
    contacts: RingDevice[],
    report: (reading: ContactReading) => void,
    stopped: Promise<void>,
    observe?: (state: ContactState, previous?: ContactState) => void
): Promise<void> {
    const subscriptions: Array<{ unsubscribe(): void }> = [];
    try {
        for (const [index, contact] of contacts.entries()) {
            let previous: ContactState | undefined;
            subscriptions.push(contact.onData.subscribe(data => {
                const state = contactState(data.faulted);
                observe?.(state, previous);
                if (state === previous) return;
                report({ number: index + 1, state, initial: previous === undefined });
                previous = state;
            }));
        }
        await stopped;
    } finally {
        for (const subscription of subscriptions) subscription.unsubscribe();
    }
}
