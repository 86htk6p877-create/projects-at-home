/**
 * @file server.ts
 * @brief Map webhook handler outcomes to HTTP responses.
 *
 * Responsibilities
 * - Log requests and translate route matches and errors into status codes.
 *
 * Design considerations
 * - The caller starts the listener. A successful response confirms request
 *   handling and says nothing about device activation.
 *
 * Dependencies
 * - Node.js HTTP, http-status-codes, request errors and logger.
 */

import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { StatusCodes } from "http-status-codes";
import { log } from "../utils/logger.js";
import { InvalidJsonError, PayloadTooLargeError } from "./request.js";

type RequestHandler = (request: IncomingMessage) => Promise<boolean>;

/** Write the status and finish the response with a plain text body. */
function send(response: ServerResponse, status: StatusCodes, body: string): void {
    response.writeHead(status);
    response.end(body);
}

/** Return an unbound server. A handler result of false maps to HTTP 404. */
export function createHttpServer(handleRequest: RequestHandler): Server {
    return createServer(async (request, response) => {
        // Retain the HTTP outcome without storing client addresses or request data.
        response.once("finish", () => log(`HTTP ${response.statusCode}`));

        try {
            const handled = await handleRequest(request);
            if (handled) {
                send(response, StatusCodes.OK, "OK");
            } else {
                send(response, StatusCodes.NOT_FOUND, "Not Found");
            }
        } catch (error) {
            if (error instanceof PayloadTooLargeError) {
                send(response, StatusCodes.REQUEST_TOO_LONG, "Payload too large");
            } else if (error instanceof InvalidJsonError) {
                log("Invalid JSON");
                send(response, StatusCodes.BAD_REQUEST, "Invalid JSON");
            } else if (request.aborted) {
                log("Request aborted");
            } else {
                log("Request handling failed");
                send(response, StatusCodes.INTERNAL_SERVER_ERROR, "Internal Server Error");
            }
        }
    });
}
