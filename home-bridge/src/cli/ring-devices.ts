/**
 * @file ring-devices.ts
 * @brief Print a private, one-shot Ring inventory from the Pi.
 *
 * Responsibilities
 * - Print a numbered device summary.
 *
 * Design considerations
 * - Keep account details and library errors out of terminal output.
 * - Stop waiting if an Alarm hub never returns its device list.
 *
 * Dependencies
 * - Shared Ring session and discovery adapter.
 */

import { withRingSession } from "../integrations/ring/session.js";
import { discoverDevices, type Inventory } from "../integrations/ring/discovery.js";

/** Number devices for this run only. The order can change between snapshots. */
function printInventory(inventory: Inventory): void {
    console.log(`Chimes: ${inventory.chimes.length}`);
    inventory.chimes.forEach((model, index) => console.log(`  Chime ${index + 1}: ${model}`));
    console.log(`Alarm base stations: ${inventory.baseStations}`);
    console.log(`Contact sensors reported: ${inventory.contacts.length}`);
    inventory.contacts.forEach((state, index) => console.log(`  Contact ${index + 1}: ${state}`));
    if (inventory.incomplete) {
        console.error("Incomplete inventory. Some Alarm locations were unavailable.");
        process.exitCode = 1;
    }
}

try {
    printInventory(await withRingSession(discoverDevices));
} catch {
    console.error("Ring discovery failed or timed out. Check connectivity and run npm run ring:verify.");
    process.exitCode = 1;
}
