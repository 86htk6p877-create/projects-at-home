/**
 * @file controller.ts
 * @brief Decide when a person crossing should simulate a ring.
 *
 * Responsibilities
 * - Log detections and apply camera eligibility, door suppression and cooldown.
 *
 * Design considerations
 * - Door and chime deadlines advance independently. Diagnostic GET
 *   requests leave both unchanged.
 *
 * Dependencies
 * - Node.js performance clock, chime configuration and logger.
 */

import { performance } from "node:perf_hooks";
import { CHIME_CAMERA_IDS, CHIME_COOLDOWN_MS, DOOR_OPEN_SUPPRESSION_MS } from "../config.js";
import { log } from "../utils/logger.js";

export enum SuppressionReason {
    CameraExcluded = "camera excluded",
    DoorRecentlyOpened = "door recently opened",
    CooldownActive = "cooldown active"
}

let nextChimeAtMs = 0;
let doorSuppressedUntilMs = 0;

/** Restart the exit window independently of chime activity. */
export function handleFrontDoorOpened(): void {
    doorSuppressedUntilMs = performance.now() + DOOR_OPEN_SUPPRESSION_MS;
    log("Front door opened: exit suppression started");
}

/** Report the first applicable reason without extending either deadline. */
function suppressionReason(cameraId: string, nowMs: number): SuppressionReason | undefined {
    if (CHIME_CAMERA_IDS && !CHIME_CAMERA_IDS.includes(cameraId)) {
        return SuppressionReason.CameraExcluded;
    }
    if (nowMs < doorSuppressedUntilMs) return SuppressionReason.DoorRecentlyOpened;
    if (nowMs < nextChimeAtMs) return SuppressionReason.CooldownActive;
    return undefined;
}

/** Log a diagnostic GET crossing without consuming the cooldown. */
export function handleLineCrossing(): void {
    log("Line crossing detected");
}

/** Log each crossing. Only an eligible simulated ring starts a new cooldown. */
export function handlePersonCrossing(cameraId: string): void {
    log("Person crossing detected");
    const nowMs = performance.now();
    const reason = suppressionReason(cameraId, nowMs);
    if (reason) {
        log(`Chime suppressed: ${reason}`);
        return;
    }

    // Reserve the shared window before any future asynchronous chime operation.
    nextChimeAtMs = nowMs + CHIME_COOLDOWN_MS;
    log("Chime simulation: would ring");
}
