/**
 * @file index.ts
 * @brief Start the Home Bridge webhook receiver.
 *
 * Responsibilities
 * - Connect the UniFi handler to the HTTP server and log startup.
 *
 * Design considerations
 * - Importing this entry point opens a listener. Ring login runs separately.
 *
 * Dependencies
 * - Receiver configuration, HTTP server, UniFi handler and logger.
 */

import { HTTP_HOST, HTTP_PORT } from "./config.js";
import { createHttpServer } from "./http/server.js";
import { handleUnifiRequest } from "./integrations/unifi.js";
import { log } from "./utils/logger.js";

const server = createHttpServer(handleUnifiRequest);

server.listen(HTTP_PORT, HTTP_HOST, () => {
    log(`Home Bridge listening on ${HTTP_HOST}:${HTTP_PORT}`);
});
