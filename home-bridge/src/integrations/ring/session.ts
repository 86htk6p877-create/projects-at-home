/**
 * @file session.ts
 * @brief Manage one authenticated Ring operation.
 *
 * Responsibilities
 * - Load credentials, serialize token updates and disconnect after use.
 *
 * Design considerations
 * - Suppress vendor logs and flush pending saves even if a command fails.
 * - The deadline bounds initial requests. Subscriptions run until shutdown.
 *
 * Dependencies
 * - Ring client, token store and Node.js timers.
 */

import { RingSetupError } from "./recovery.js";
import { RingApi } from "ring-client-api";
import { useLogger } from "ring-client-api/util";
import { loadRefreshToken, saveRefreshToken } from "./credentials.js";

const COMMAND_TIMEOUT_MS = 30_000;
useLogger({ logInfo() {}, logError() {} });

/** Each operation needs a fresh deadline even in a long-running session. */
export async function withDeadline<T>(run: (deadline: Promise<never>) => Promise<T>): Promise<T> {
    let timer: NodeJS.Timeout | undefined;
    try {
        const timeout = new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error("timeout")), COMMAND_TIMEOUT_MS);
        });
        return await run(timeout);
    } finally {
        clearTimeout(timer);
    }
}

/** Serialize token updates and finish pending writes even if the command fails. */
export async function withRingSession<T>(
    operation: (api: RingApi, deadline: Promise<never>) => Promise<T>
): Promise<T> {
    const refreshToken = await loadRefreshToken().catch(() => {
        throw new RingSetupError("Cannot read Ring credentials");
    });
    const api = new RingApi({ refreshToken });
    let writes = Promise.resolve();
    let storageFailed = false;
    const subscription = api.onRefreshTokenUpdated.subscribe(({ newRefreshToken }) => {
        writes = writes.then(() => saveRefreshToken(newRefreshToken)).catch(() => {
            storageFailed = true;
        });
    });

    try {
        return await withDeadline(deadline => operation(api, deadline));
    } finally {
        api.disconnect();
        subscription.unsubscribe();
        await writes;
        if (storageFailed) {
            console.error("Failed to save the updated Ring token. Check storage before retrying.");
            throw new RingSetupError("Cannot persist Ring credentials");
        }
    }
}
