#!/bin/bash
# Exercise a locally built receiver with no host mounts, external network or published ports.
set -euo pipefail
image=${1:-home-bridge:dev}
id=$(docker run --pull=never --detach --network none --read-only "$image")
trap 'docker rm -f "$id" >/dev/null' EXIT

# The container has its own loopback interface. Wait for startup before sending events.
docker exec -i "$id" node --dns-result-order=ipv4first --input-type=module <<'JS'
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";

assert.notEqual(process.getuid(), 0);
assert.equal(process.versions.node.split(".")[0], "24");
for (const path of ["src", "tests", "node_modules/typescript", process.env.HOME + "/.config/home-bridge"]) {
    assert.equal(existsSync(path), false, path);
}
const base = "http://localhost:8080/unifi/";
const timeoutMs = 1000;
const attempts = 30;
for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
        const response = await fetch(base + "line-crossing", { signal: AbortSignal.timeout(timeoutMs) });
        assert.equal(response.status, 200);
        assert.equal(await response.text(), "OK");
        break;
    } catch (error) {
        if (error.cause?.code !== "ECONNREFUSED" || attempt === attempts) throw error;
        await delay(250);
    }
}
const sourceEvent = { camera: "test", type: "smartDetectLine", smartDetectTypes: ["person"] };
const trigger = { key: "line_crossed", sourceEvent };
const response = await fetch(base + "events", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ alarm: { triggers: [trigger, trigger] } }),
    signal: AbortSignal.timeout(timeoutMs)
});
assert.equal(response.status, 200);
assert.equal(await response.text(), "OK");
console.log(process.version, process.arch, "non-root runtime and HTTP checks passed");
JS
docker stop --timeout 10 "$id" >/dev/null
test "$(docker inspect -f '{{.State.ExitCode}}' "$id")" = 0
logs=$(docker logs "$id" 2>&1)
test "$(grep -Fc 'Chime simulation: would ring' <<< "$logs")" = 1
test "$(grep -Fc 'Chime suppressed: cooldown active' <<< "$logs")" = 1
echo "PASS simulation, cooldown and graceful shutdown"
