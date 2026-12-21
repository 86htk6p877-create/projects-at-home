/**
 * @file controller.ts
 * @brief Decide when a person crossing should request playback.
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
import { LIVE_CHIME, CHIME_CAMERA_IDS, CHIME_COOLDOWN_MS, DOOR_CLOSE_SUPPRESSION_MS } from "../config.js";
import { log } from "../utils/logger.js";

export enum SuppressionReason {
    CameraExcluded = "camera excluded",
    DoorOpen = "door open",
    DoorRecentlyClosed = "door recently closed",
    CooldownActive = "cooldown active"
}

export interface Chime {
    ring(): Promise<boolean>;
}

let chime: Chime | undefined;

/** Play only while a live device is available. Keep HTTP independent of cloud latency. */
export function setChime(device: Chime | undefined): void {
    chime = device;
}

/** A timeout may follow audible playback. Keep the cooldown and never retry. */
async function requestPlayback(device: Chime): Promise<void> {
    try {
        log(await device.ring() ? "Chime request accepted" : "Chime skipped: no unique target");
    } catch {
        log("Chime request failed or timed out");
    }
}

let nextChimeAtMs = 0;
let doorOpen = false;
let doorSuppressedUntilMs = 0;
let doorNotice: NodeJS.Timeout | undefined;
let cooldownNotice: NodeJS.Timeout | undefined;

/** Notifications are diagnostic. Only the monotonic deadlines control playback. */
function announceWindow(reason: SuppressionReason, durationMs: number): NodeJS.Timeout {
    const millisecondsPerSecond = 1000;
    log(`Suppression started: ${reason} (${durationMs / millisecondsPerSecond}s)`);
    const notice = setTimeout(() => log(`Suppression ended: ${reason}`), durationMs);
    // A pending notice should never delay shutdown.
    notice.unref();
    return notice;
}

/** An initial closed reading is idle. Only a confirmed close after open starts a timer. */
export function handleFrontDoorState(state: "open" | "closed"): void {
    const open = state === "open";
    if (doorOpen === open) return;
    doorOpen = open;
    if (open) {
        clearTimeout(doorNotice);
        doorSuppressedUntilMs = 0;
        log("Front door open");
        log("Suppression started: door open");
        return;
    }

    log("Front door closed");
    doorSuppressedUntilMs = performance.now() + DOOR_CLOSE_SUPPRESSION_MS;
    doorNotice = announceWindow(SuppressionReason.DoorRecentlyClosed, DOOR_CLOSE_SUPPRESSION_MS);
}

/** Report the first applicable reason without extending either deadline. */
function suppressionReason(cameraId: string, nowMs: number): SuppressionReason | undefined {
    if (CHIME_CAMERA_IDS && !CHIME_CAMERA_IDS.includes(cameraId)) {
        return SuppressionReason.CameraExcluded;
    }
    if (doorOpen) return SuppressionReason.DoorOpen;
    if (nowMs < doorSuppressedUntilMs) return SuppressionReason.DoorRecentlyClosed;
    if (nowMs < nextChimeAtMs) return SuppressionReason.CooldownActive;
    return undefined;
}

/** Log a diagnostic GET crossing without consuming the cooldown. */
export function handleLineCrossing(): void {
    log("Line crossing detected");
}

/** Log each crossing. Only an eligible playback decision starts a new cooldown. */
export function handlePersonCrossing(cameraId: string): void {
    log("Person crossing detected");
    const nowMs = performance.now();
    const reason = suppressionReason(cameraId, nowMs);
    if (reason) {
        log(`Chime suppressed: ${reason}`);
        return;
    }

    if (LIVE_CHIME && !chime) {
        log("Chime skipped: live device unavailable");
        return;
    }

    // Reserve the shared window before any future asynchronous chime operation.
    nextChimeAtMs = nowMs + CHIME_COOLDOWN_MS;
    clearTimeout(cooldownNotice);
    cooldownNotice = announceWindow(SuppressionReason.CooldownActive, CHIME_COOLDOWN_MS);
    if (LIVE_CHIME && chime) void requestPlayback(chime);
    else log("Chime simulation: would ring");
}
