/**
 * @file discovery.ts
 * @brief Read a snapshot of Ring chimes and Alarm contact sensors.
 *
 * Responsibilities
 * - Query Ring and return only the fields needed for a local diagnostic.
 *
 * Design considerations
 * - Avoid registering a push receiver or sending commands to devices.
 * - A missing alarm response must never look like a closed contact.
 *
 * Dependencies
 * - Ring inventory and Alarm APIs.
 */

import { ChimeModel, Location, RingDeviceType, type RingApi, type RingDevice } from "ring-client-api";

export type ContactState = "open" | "closed" | "unknown";

export interface Inventory {
    chimes: string[];
    baseStations: number;
    contacts: ContactState[];
    incomplete: boolean;
}

/** Keep an absent or malformed contact reading distinct from a closed contact. */
export function contactState(faulted: unknown): ContactState {
    if (faulted === true) return "open";
    if (faulted === false) return "closed";
    return "unknown";
}

/** Keep Alarm connections open only while the caller uses the discovered contacts. */
export async function withContacts<T>(
    api: RingApi,
    deadline: Promise<never>,
    use: (inventory: Inventory, contacts: RingDevice[]) => Promise<T>
): Promise<T> {
    const { chimes, baseStations } = await Promise.race([api.fetchRingDevices(), deadline]);
    const pending = new Set(baseStations.map(station => station.location_id));
    const connections: Location[] = [];
    const contacts: RingDevice[] = [];

    try {
        // Avoid the push registration performed by getLocations().
        const locations = pending.size
            ? await Promise.race([api.fetchRawLocations(), deadline])
            : [];
        for (const details of locations) {
            if (!pending.has(details.location_id)) continue;
            const location = new Location(details, [], [], [], {
                hasHubs: true,
                hasAlarmBaseStation: true
            }, api.restClient);
            connections.push(location);
            try {
                const devices = await Promise.race([location.getDevices(), deadline]);
                contacts.push(...devices.filter(device => device.deviceType === RingDeviceType.ContactSensor));
                pending.delete(details.location_id);
            } catch {
                // A missing response leaves this location pending and the snapshot incomplete.
                continue;
            }
        }
        return await use({
            chimes: chimes.map(({ kind }) => ChimeModel[kind] ?? "Unknown chime"),
            baseStations: baseStations.length,
            contacts: contacts.map(device => contactState(device.data.faulted)),
            incomplete: pending.size > 0
        }, contacts);
    } finally {
        for (const location of connections) location.disconnect();
    }
}

/** Report inventory without names, identifiers, addresses or raw API responses. */
export function discoverDevices(api: RingApi, deadline: Promise<never>): Promise<Inventory> {
    return withContacts(api, deadline, async inventory => inventory);
}
