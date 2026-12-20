/**
 * @file ring-chime.ts
 * @brief Run an audible chime diagnostic independently of the receiver.
 *
 * Responsibilities
 * - Report target selection and cloud acknowledgement without device identifiers.
 *
 * Design considerations
 * - A timeout can occur after playback. Never retry from this command.
 *
 * Dependencies
 * - Shared Ring session and chime adapter.
 */

import { playChime } from "../integrations/ring/chime.js";
import { withRingSession } from "./ring-session.js";

const args = process.argv.slice(2);
if (args.length !== 1 || args[0] !== "motion") {
    console.error("Usage: npm run ring:chime -- motion");
    process.exit(1);
}

try {
    if (await withRingSession(playChime)) {
        console.log("Ring accepted the chime request. Confirm the sound at the device.");
    } else {
        console.error("No playback requested. Expected exactly one chime, a Chime v2.");
        process.exitCode = 1;
    }
} catch {
    console.error("Chime request failed or timed out. Check for playback before retrying.");
    process.exitCode = 1;
}
