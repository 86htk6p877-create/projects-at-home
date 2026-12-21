// Exercise the dashboard's overlapping windows with a synthetic monotonic clock.
import { test } from "node:test";
import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";

test("Metrics follow door and cooldown independently and exclude camera identifiers", async t => {
    process.env.LIVE_CHIME = "0";
    delete process.env.CHIME_CAMERA_IDS;
    const { bridgeMetrics } = await import("../dist/metrics.js");
    const { handleFrontDoorState, handlePersonCrossing, controllerSnapshot } = await import("../dist/core/controller.js");
    let seconds = 0;
    t.mock.method(performance, "now", () => seconds * 1000);
    const timers = (time, door, cooldown) => {
        seconds = time;
        const state = controllerSnapshot();
        assert.deepEqual([state.door, state.cooldown], [door, cooldown]);
    };
    assert.equal(controllerSnapshot().contact, "Unknown");
    handleFrontDoorState("closed");
    handlePersonCrossing("private-fixture");
    timers(5, 0, 25);
    handleFrontDoorState("open");
    seconds = 12;
    handleFrontDoorState("closed");
    timers(24, 18, 6);
    handlePersonCrossing("private-fixture");
    assert.match(bridgeMetrics(), /bridge_suppressed_total\{reason="door recently closed"\} 1/);
    assert.doesNotMatch(bridgeMetrics(), /private-fixture/);
    timers(30, 12, 0);
    seconds = 35;
    handleFrontDoorState("open");
    timers(42, 0, 0);
    seconds = 50;
    handleFrontDoorState("closed");
    timers(80, 0, 0);
    assert.equal(controllerSnapshot().doorChanges, 4);
});
