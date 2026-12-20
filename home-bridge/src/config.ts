/** Receiver limits and chime policy. Camera settings are read once at startup. */

export const HTTP_HOST = "0.0.0.0";
export const HTTP_PORT = 8080;
export const MAX_BODY_SIZE_BYTES = 64 * 1024;

export const CHIME_COOLDOWN_MS = 30_000;

// Leave unset to accept all cameras. Keep real identifiers out of source control.
export const CHIME_CAMERA_IDS = process.env.CHIME_CAMERA_IDS
    ?.split(",").map(id => id.trim()).filter(Boolean);
