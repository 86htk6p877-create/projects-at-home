// Retain the original curl checks on an OS-assigned loopback port.
import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createHttpServer } from "../dist/http/server.js";
import { handleUnifiRequest } from "../dist/integrations/unifi.js";

test("Webhook routes, JSON responses and the 64 KiB boundary", async t => {
    const messages = [];
    t.mock.method(console, "log", line => messages.push(line));
    const server = createHttpServer(handleUnifiRequest);
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    t.after(() => server[Symbol.asyncDispose]());
    const base = "http://127.0.0.1:" + server.address().port;

    /** Compare both fields previously printed by curl. */
    async function check(path, status, message, body) {
        const response = await fetch(base + path, body === undefined ? {} : { method: "POST", body });
        assert.equal(response.status, status);
        assert.equal(await response.text(), message);
    }

    await check("/unifi/line-crossing", 200, "OK");
    await check("/unifi/line-crossing?test", 404, "Not Found");
    await check("/private-path?key=private-query", 404, "Not Found");
    await check("/unifi/events", 200, "OK", '{"field":"private-body"}');
    assert.ok(messages.some(line => line.endsWith("HTTP 404")));
    assert.ok(messages.some(line => line.endsWith("HTTP 200")));
    for (const line of messages) {
        assert.doesNotMatch(line, /private-|\/unifi|127\.0\.0\.1/);
    }
    await check("/unifi/events", 200, "OK", '{"test":true}');
    await check("/unifi/events", 400, "Invalid JSON", "{");
    for (const size of [65_535, 65_536]) {
        await check("/unifi/events", 200, "OK", "1".padEnd(size));
    }
    await check("/unifi/events", 413, "Payload too large", "1".padEnd(65_537));
});
