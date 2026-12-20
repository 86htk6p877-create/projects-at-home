/**
 * @file chime.ts
 * @brief Request the configured motion sound from one Ring Chime v2.
 *
 * Responsibilities
 * - Verify the target before requesting playback through the Ring cloud.
 *
 * Design considerations
 * - Refuse ambiguous inventories. A successful response cannot confirm audibility.
 *
 * Dependencies
 * - Ring inventory and chime APIs.
 */

import { RingChime, type RingApi } from "ring-client-api";

/** Return false without playback unless the account has exactly one chime of the expected model. */
export async function playChime(
    api: RingApi,
    deadline: Promise<never>
): Promise<boolean> {
    const { chimes } = await Promise.race([api.fetchRingDevices(), deadline]);
    if (chimes.length !== 1 || chimes[0].kind !== "chime_v2") return false;

    const chime = new RingChime(chimes[0], api.restClient);
    await Promise.race([chime.playSound("motion"), deadline]);
    return true;
}
