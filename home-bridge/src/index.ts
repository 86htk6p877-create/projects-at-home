import { createServer } from "node:http";

const PORT = 8080;
const HOST = "0.0.0.0";
const MAX_BODY_SIZE = 64 * 1024;

function log(message: string): void {
    console.log(`${new Date().toLocaleString()} - ${message}`);
}

function handleLineCrossing(): void {
    log("Line crossing detected");
}

function handleUnifiEvent(event: unknown): void {
    log("UniFi event received");
    console.log(JSON.stringify(event, null, 4));
}

const server = createServer((req, res) => {

    log(`${req.socket.remoteAddress} - ${req.method} ${req.url}`);

    // Existing GET endpoint
    if (req.method === "GET" &&
        req.url === "/unifi/line-crossing") {

        handleLineCrossing();

        res.writeHead(200);
        res.end("OK");

        return;
    }

    // New POST endpoint
    if (req.method === "POST" &&
        req.url === "/unifi/events") {

        const chunks: Buffer[] = [];
        let bodySize = 0;
        let rejected = false;

        req.on("data", (chunk: Buffer) => {

            if (rejected) return;

            bodySize += chunk.length;

            if (bodySize > MAX_BODY_SIZE) {
                rejected = true;
                res.writeHead(413);
                res.end("Payload too large");
                return;
            }

            chunks.push(chunk);
        });

        req.on("end", () => {

            if (rejected) return;

            try {
                const body = Buffer.concat(chunks).toString();
                const event: unknown = JSON.parse(body);

                handleUnifiEvent(event);

                res.writeHead(200);
                res.end("OK");

            } catch (error) {

                log(`Invalid payload: ${error}`);

                res.writeHead(400);
                res.end("Invalid JSON");
            }
        });

        req.on("error", (error) => {
            log(`Request error: ${error.message}`);
        });

        return;
    }

    res.writeHead(404);
    res.end("Not Found");
});

server.listen(PORT, HOST, () => {
    log(`Home Bridge listening on ${HOST}:${PORT}`);
});