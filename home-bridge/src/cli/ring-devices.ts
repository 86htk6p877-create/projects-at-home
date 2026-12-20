/**
 * @file ring-devices.ts
 * @brief Print a private, one-shot Ring inventory from the Pi.
 *
 * Responsibilities
 * - Persist rotated credentials and print a numbered device summary.
 *
 * Design considerations
 * - Keep account details and library errors out of terminal output.
 * - Stop waiting if an Alarm hub never returns its device list.
 *
 * Dependencies
 * - Ring client, credential storage and discovery adapter.
 */

import { RingApi } from "ring-client-api";
import { useLogger } from "ring-client-api/util";
import { loadRefreshToken, saveRefreshToken } from "../integrations/ring/credentials.js";
import { discoverDevices, type Inventory } from "../integrations/ring/discovery.js";

const DISCOVERY_TIMEOUT_MS = 30_000;
useLogger({ logInfo() {}, logError() {} });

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

/** Serialize token updates and finish pending writes even if discovery fails. */
async function main(): Promise<void> {
    const api = new RingApi({ refreshToken: await loadRefreshToken() });
    let writes = Promise.resolve();
    let storageFailed = false;
    const subscription = api.onRefreshTokenUpdated.subscribe(({ newRefreshToken }) => {
        writes = writes.then(() => saveRefreshToken(newRefreshToken)).catch(() => {
            storageFailed = true;
        });
    });

    let timer: NodeJS.Timeout | undefined;
    try {
        const timeout = new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error("timeout")), DISCOVERY_TIMEOUT_MS);
        });
        printInventory(await discoverDevices(api, timeout));
    } finally {
        clearTimeout(timer);
        api.disconnect();
        subscription.unsubscribe();
        await writes;
        if (storageFailed) {
            console.error("Failed to save the updated Ring token. Check storage before retrying.");
            process.exitCode = 1;
        }
    }
}

try {
    await main();
} catch {
    console.error("Ring discovery failed or timed out. Check connectivity and run npm run ring:verify.");
    process.exitCode = 1;
}
