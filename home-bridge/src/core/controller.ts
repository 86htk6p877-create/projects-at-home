/**
 * @file controller.ts
 * @brief Decide when a person crossing should simulate a ring.
 *
 * Responsibilities
 * - Log detections and apply camera eligibility and a shared cooldown.
 *
 * Design considerations
 * - Only a simulated ring advances the monotonic deadline. Diagnostic GET
 *   requests leave it unchanged.
 *
 * Dependencies
 * - Node.js performance clock, chime configuration and logger.
 */

import { performance } from "node:perf_hooks";
import { CHIME_CAMERA_IDS, CHIME_COOLDOWN_MS } from "../config.js";
import { log } from "../utils/logger.js";

let nextChimeAtMs = 0;

/** Log a diagnostic GET crossing without consuming the cooldown. */
export function handleLineCrossing(): void {
    log("Line crossing detected");
}

/** Log each crossing. Only an eligible simulated ring starts a new cooldown. */
export function handlePersonCrossing(cameraId: string): void {
    log("Person crossing detected");
    if (CHIME_CAMERA_IDS && !CHIME_CAMERA_IDS.includes(cameraId)) {
        log("Chime suppressed: camera excluded");
        return;
    }

    const nowMs = performance.now();
    if (nowMs < nextChimeAtMs) {
        log("Chime suppressed: cooldown active");
        return;
    }

    // Reserve the shared window before any future asynchronous chime operation.
    nextChimeAtMs = nowMs + CHIME_COOLDOWN_MS;
    log("Chime simulation: would ring");
}
