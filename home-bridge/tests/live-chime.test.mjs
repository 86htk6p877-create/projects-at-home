// Exercise live mode with an in-memory chime. No Ring credentials or network access.
import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { test } from "node:test";

test("Live playback requires readiness and reserves cooldown before awaiting playback", async t => {
    process.env.LIVE_CHIME = "1";
    process.env.CHIME_CAMERA_IDS = "door,street";
    const { setChime, handlePersonCrossing, handleFrontDoorState } =
        await import("../dist/core/controller.js");
    let now = 0;
    t.mock.method(performance, "now", () => now);
    const logs = [];
    t.mock.method(console, "log", line => logs.push(line));
    const pending = Promise.withResolvers();
    const ring = t.mock.fn(() => pending.promise);
    handlePersonCrossing("door");
    assert.match(logs.at(-1), /unavailable/);
    setChime({ ring });
    handleFrontDoorState("closed");
    handlePersonCrossing("door");
    now = 1000;
    handlePersonCrossing("street");
    assert.equal(ring.mock.callCount(), 1);
    pending.reject(new Error("timeout"));
    await Promise.resolve();
    assert.match(logs.at(-1), /failed or timed out/);
    handlePersonCrossing("street");
    assert.equal(ring.mock.callCount(), 1);
    handleFrontDoorState("open");
    handleFrontDoorState("closed");
    now = 30000;
    handlePersonCrossing("door");
    assert.equal(ring.mock.callCount(), 1);
    now = 31000;
    ring.mock.mockImplementation(async () => true);
    handlePersonCrossing("street");
    await Promise.resolve();
    assert.equal(ring.mock.callCount(), 2);
    assert.match(logs.at(-1), /request accepted/);
    setChime(undefined);
    now = 61000;
    handlePersonCrossing("door");
    assert.equal(ring.mock.callCount(), 2);
});
