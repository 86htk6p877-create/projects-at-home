/** Read bounded HTTP bodies before vendor-specific validation. */

import type { IncomingMessage } from "node:http";

export class PayloadTooLargeError extends Error {}
export class InvalidJsonError extends Error {}

/** Parse a body up to and including limitBytes. Reject oversize and malformed JSON separately. */
export async function readJson(request: IncomingMessage, limitBytes: number): Promise<unknown> {
    const chunks: Buffer[] = [];
    let sizeBytes = 0;

    // Keep the socket open for the 413 response when we stop reading early.
    for await (const chunk of request.iterator({ destroyOnReturn: false })) {
        sizeBytes += chunk.length;
        if (sizeBytes > limitBytes) {
            request.resume();
            throw new PayloadTooLargeError();
        }
        chunks.push(chunk);
    }

    const body = Buffer.concat(chunks, sizeBytes).toString("utf8");
    try {
        return JSON.parse(body);
    } catch (error) {
        if (error instanceof SyntaxError) {
            throw new InvalidJsonError();
        }
        throw error;
    }
}
