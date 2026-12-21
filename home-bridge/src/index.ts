/**
 * @file index.ts
 * @brief Start the Home Bridge webhook receiver.
 *
 * Responsibilities
 * - Connect UniFi webhooks and optional Ring door events to the controller.
 *
 * Design considerations
 * - The HTTP receiver remains available if the door monitor fails.
 *
 * Dependencies
 * - HTTP server, UniFi and Ring integrations, controller and logger.
 */

import { handleFrontDoorState, setChime } from "./core/controller.js";
import { monitorFrontDoor } from "./integrations/ring/front-door.js";
import { HTTP_HOST, HTTP_PORT, LIVE_CHIME } from "./config.js";
import { createHttpServer } from "./http/server.js";
import { handleUnifiRequest } from "./integrations/unifi.js";
import { log } from "./utils/logger.js";
import { startMetrics } from "./metrics.js";

const metrics = process.env.BRIDGE_METRICS === "1" ? startMetrics() : undefined;
const server = createHttpServer(handleUnifiRequest);

/** Closing the listener also releases the Ring subscription. */
function shutdown(): void {
    metrics?.server.close();
    server.close();
}

server.listen(HTTP_PORT, HTTP_HOST, () => {
    process.once("SIGINT", shutdown);
    process.once("SIGTERM", shutdown);
    const stopped = new Promise<void>(resolve => server.once("close", resolve));
    log(LIVE_CHIME ? "Live motion chime requested" : "Simulating chime playback");
    monitorFrontDoor(handleFrontDoorState, stopped, LIVE_CHIME ? setChime : undefined,
        metrics?.observe, metrics?.retrying).catch(() => {
        metrics?.offline();
        log("Door suppression unavailable: check sensor mapping and Ring connectivity");
    });
    log(`Home Bridge listening on port ${HTTP_PORT}`);
});
