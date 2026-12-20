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

import { ChimeModel, Location, RingDeviceType, type RingApi } from "ring-client-api";

type ContactState = "open" | "closed" | "unknown";

export interface Inventory {
    chimes: string[];
    baseStations: number;
    contacts: ContactState[];
    incomplete: boolean;
}

/** Keep an absent or malformed contact reading distinct from a closed contact. */
function contactState(faulted: unknown): ContactState {
    if (faulted === true) return "open";
    if (faulted === false) return "closed";
    return "unknown";
}

/** Report inventory without names, identifiers, addresses or raw API responses. */
export async function discoverDevices(api: RingApi, deadline: Promise<never>): Promise<Inventory> {
    const { chimes, baseStations } = await Promise.race([api.fetchRingDevices(), deadline]);
    const inventory: Inventory = {
        chimes: chimes.map(({ kind }) => ChimeModel[kind] ?? "Unknown chime"),
        baseStations: baseStations.length,
        contacts: [],
        incomplete: false
    };
    if (!baseStations.length) return inventory;

    // getLocations() also registers for push notifications. Only open Alarm connections.
    const pending = new Set(baseStations.map(station => station.location_id));
    const locations = await Promise.race([api.fetchRawLocations(), deadline]);
    for (const details of locations) {
        if (!pending.has(details.location_id)) continue;
        const location = new Location(details, [], [], [], {
            hasHubs: true,
            hasAlarmBaseStation: true
        }, api.restClient);
        try {
            const devices = await Promise.race([location.getDevices(), deadline]);
            for (const device of devices) {
                if (device.deviceType === RingDeviceType.ContactSensor) {
                    inventory.contacts.push(contactState(device.data.faulted));
                }
            }
            pending.delete(details.location_id);
        } catch {
            // Leave this location pending so the summary flags missing data.
            inventory.incomplete = true;
        } finally {
            location.disconnect();
        }
    }
    inventory.incomplete ||= pending.size > 0;
    return inventory;
}
