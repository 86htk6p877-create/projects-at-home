// Advance the two notification timers without real delays or Ring access.
import assert from "node:assert/strict";
import { test } from "node:test";

test("Reopening replaces only the door expiry and both endings log without crossings", async t => {
    process.env.LIVE_CHIME = "0";
    process.env.CHIME_CAMERA_IDS = "street";
    const { handleFrontDoorState, handlePersonCrossing } = await import("../dist/core/controller.js");
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const messages = [];
    t.mock.method(console, "log", line => messages.push(line.split(" - ").at(-1)));

    handlePersonCrossing("street");
    handlePersonCrossing("street");
    t.mock.timers.tick(5000);
    handleFrontDoorState("open");
    handleFrontDoorState("closed");
    handlePersonCrossing("street");
    t.mock.timers.tick(10000);
    handleFrontDoorState("open");
    handleFrontDoorState("closed");

    assert.ok(messages.includes("Suppression started: cooldown active (30s)"));
    assert.ok(messages.includes("Chime suppressed: cooldown active"));
    assert.ok(messages.includes("Suppression started: door recently closed (30s)"));
    assert.ok(messages.includes("Chime suppressed: door recently closed"));

    const endings = () => messages.filter(line => line.startsWith("Suppression ended"));
    t.mock.timers.tick(14999);
    assert.deepEqual(endings(), []);
    t.mock.timers.tick(1);
    assert.deepEqual(endings(), ["Suppression ended: cooldown active"]);
    t.mock.timers.tick(14999);
    assert.equal(endings().length, 1);
    t.mock.timers.tick(1);
    assert.deepEqual(endings(), [
        "Suppression ended: cooldown active",
        "Suppression ended: door recently closed"
    ]);
});
