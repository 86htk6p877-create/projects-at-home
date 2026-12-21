/**
 * @file recovery.ts
 * @brief Supervise one Ring monitor session at a time.
 *
 * Responsibilities
 * - Wait for cleanup before reconnecting and stop on configuration errors.
 *
 * Design considerations
 * - Retry the subscription only. Never replay a crossing or playback request.
 *
 * Dependencies
 * - Node.js cancellable timers and the bridge logger.
 */
import timers from "node:timers/promises";
import { log } from "../../utils/logger.js";

const RETRY_SECONDS = [5, 10, 20, 40, 60] as const;
const MS_PER_SECOND = 1000;

/** Local setup failures require intervention before opening a new session. */
export class RingSetupError extends Error {}

/** Detect credential rejection without forwarding vendor diagnostics to logs. */
function needsAttention(error: unknown): boolean {
    if (error instanceof RingSetupError) return true;
    if (!(error instanceof Error)) return false;
    if (error.message.startsWith("Refresh token is not valid") ||
        error.message.startsWith("Your Ring account is configured to use 2-factor")) return true;
    if ("response" in error && typeof error.response === "object" && error.response !== null &&
        "status" in error.response && [401, 403].includes(Number(error.response.status))) return true;
    return error.cause instanceof Error && needsAttention(error.cause);
}

/** A confirmed contact reading resets backoff. An orderly return ends supervision. */
export async function recoverMonitor(
    attempt: (ready: () => void) => Promise<void>,
    signal: AbortSignal,
    onRetry?: () => void
): Promise<void> {
    let step = 0;
    while (!signal.aborted) {
        try {
            await attempt(() => { step = 0; });
            return;
        } catch (error) {
            if (signal.aborted) return;
            if (needsAttention(error)) throw new RingSetupError("Check Ring credentials or mapping");
        }
        onRetry?.();
        const seconds = RETRY_SECONDS[step];
        log(`Ring monitor unavailable. Retrying in ${seconds}s`);
        step = Math.min(step + 1, RETRY_SECONDS.length - 1);
        try {
            await timers.setTimeout(seconds * MS_PER_SECOND, undefined, { signal });
        } catch (error) {
            if (!signal.aborted) throw error;
        }
    }
}
