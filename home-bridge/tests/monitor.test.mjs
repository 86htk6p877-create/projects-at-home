// Use synthetic Ring streams to verify snapshots, independent transitions and cleanup.
import { test } from "node:test";
import assert from "node:assert/strict";
import { watchContacts } from "../dist/integrations/ring/monitor.js";

/** Mimic Ring's immediate snapshot, then allow manual updates. */
function contact(initial) {
    const listeners = new Set();
    return {
        name: "private-name",
        listeners,
        onData: {
            subscribe(listener) {
                listeners.add(listener);
                listener({ faulted: initial });
                return { unsubscribe: () => listeners.delete(listener) };
            }
        },
        update(faulted) {
            for (const listener of listeners) listener({ faulted });
        }
    };
}

test("Only changes after each snapshot are reported, even when contacts alternate", async () => {
    const first = contact(false);
    const second = contact(true);
    const readings = [];
    const stop = Promise.withResolvers();
    const watching = watchContacts([first, second], event => readings.push(event), stop.promise);
    first.update(false);
    first.update(true);
    first.update(true);
    second.update(false);
    first.update(false);
    stop.resolve();
    await watching;
    first.update(true);
    assert.deepEqual(readings, [
        { number: 1, state: "closed", initial: true },
        { number: 2, state: "open", initial: true },
        { number: 1, state: "open", initial: false },
        { number: 2, state: "closed", initial: false },
        { number: 1, state: "closed", initial: false }
    ]);
    assert.equal(first.listeners.size + second.listeners.size, 0);
});

test("Unknown stays distinct from closed and cleanup runs on failure", async () => {
    const sensor = contact(undefined);
    const states = [];
    const watching = watchContacts([sensor], event => states.push(event.state), Promise.reject(Error("stop")));
    sensor.update(undefined);
    sensor.update(false);
    await assert.rejects(watching, /stop/);
    assert.deepEqual(states, ["unknown", "closed"]);
    assert.equal(sensor.listeners.size, 0);
});
