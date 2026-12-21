// Advance retry delays with a virtual clock. No Ring traffic or stored credentials.
import assert from "node:assert/strict";
import { setImmediate as settle } from "node:timers/promises";
import { test } from "node:test";
import { recoverMonitor, RingSetupError } from "../dist/integrations/ring/recovery.js";

test("Retries cap at 60 seconds, reset after a reading and cancel on shutdown", async t => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const stop = new AbortController();
    const logs = [];
    t.mock.method(console, "log", line => logs.push(line));
    let attempts = 0;
    let active = 0;
    const run = recoverMonitor(async ready => {
        assert.equal(++active, 1);
        attempts++;
        if (attempts === 7) ready();
        await Promise.resolve();
        active--;
        throw new Error("private-detail");
    }, stop.signal);
    await settle();
    try {
        for (const seconds of [5, 10, 20, 40, 60, 60, 5]) {
            const count = attempts;
            t.mock.timers.tick(seconds * 1000 - 1);
            await settle();
            assert.equal(attempts, count);
            t.mock.timers.tick(1);
            await settle();
            assert.equal(attempts, count + 1);
        }
        assert.doesNotMatch(logs.join(" "), /private-detail/);
    } finally {
        stop.abort();
        await run;
    }
    t.mock.timers.tick(120000);
    assert.equal(attempts, 8);
});

test("Configuration and rejected credentials stop without retrying", async () => {
    for (const error of [new RingSetupError(), new Error("Refresh token is not valid."),
        new Error("auth", { cause: Object.assign(new Error(), { response: { status: 401 } }) })]) {
        await assert.rejects(recoverMonitor(async () => { throw error; },
            new AbortController().signal, assert.fail), RingSetupError);
    }
});
