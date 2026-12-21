/**
 * @file config.ts
 * @brief Define receiver limits and chime policy.
 *
 * Responsibilities
 * - Set the listener address, payload limit, cooldown and eligible cameras.
 *
 * Design considerations
 * - Camera settings are read once. An unset list allows all cameras, while an
 *   empty list allows none.
 *
 * Dependencies
 * - The LIVE_CHIME and CHIME_CAMERA_IDS environment variable.
 */

export const HTTP_HOST = "0.0.0.0";
export const HTTP_PORT = 8080;
export const MAX_BODY_SIZE_BYTES = 64 * 1024;

export const LIVE_CHIME = process.env.LIVE_CHIME === "1";
export const CHIME_COOLDOWN_MS = 30_000;
export const DOOR_REFRESH_INTERVAL_MS = 30_000;
export const DOOR_CLOSE_SUPPRESSION_MS = 30_000;

// Leave unset to accept all cameras. Keep real identifiers out of source control.
export const CHIME_CAMERA_IDS = process.env.CHIME_CAMERA_IDS
    ?.split(",").map(id => id.trim()).filter(Boolean);
