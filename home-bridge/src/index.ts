/** Start the webhook receiver. Ring authentication runs in a separate process. */

import { HTTP_HOST, HTTP_PORT } from "./config.js";
import { createHttpServer } from "./http/server.js";
import { handleUnifiRequest } from "./integrations/unifi.js";
import { log } from "./utils/logger.js";

const server = createHttpServer(handleUnifiRequest);

server.listen(HTTP_PORT, HTTP_HOST, () => {
    log(`Home Bridge listening on ${HTTP_HOST}:${HTTP_PORT}`);
});
