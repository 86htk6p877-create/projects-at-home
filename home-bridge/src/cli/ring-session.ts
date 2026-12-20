/**
 * @file ring-session.ts
 * @brief Manage one authenticated Ring diagnostic command.
 *
 * Responsibilities
 * - Load credentials, serialize token updates and disconnect after use.
 *
 * Design considerations
 * - Suppress vendor logs and flush pending saves even if a command fails.
 * - Each operation must race its network calls against the supplied deadline.
 *
 * Dependencies
 * - Ring client, token store and Node.js timers.
 */

import { RingApi } from "ring-client-api";
import { useLogger } from "ring-client-api/util";
import { loadRefreshToken, saveRefreshToken } from "../integrations/ring/credentials.js";

const COMMAND_TIMEOUT_MS = 30_000;
useLogger({ logInfo() {}, logError() {} });

/** Serialize token updates and finish pending writes even if the command fails. */
export async function withRingSession<T>(
    operation: (api: RingApi, deadline: Promise<never>) => Promise<T>
): Promise<T> {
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
            timer = setTimeout(() => reject(new Error("timeout")), COMMAND_TIMEOUT_MS);
        });
        return await operation(api, timeout);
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
