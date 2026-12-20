// Exercise the real RingChime request builder with a recording transport.
// No account credentials, network calls or physical playback are involved.
import { test } from "node:test";
import assert from "node:assert/strict";
import { playChime } from "../dist/integrations/ring/chime.js";

const pending = new Promise(() => {});
const target = { kind: "chime_v2", id: 42 };

/** Supply a synthetic inventory and record each attempted cloud operation. */
function fakeApi(chimes) {
    const requests = [];
    return {
        requests,
        fetchRingDevices: async () => ({ chimes }),
        restClient: { request: async options => requests.push(options) }
    };
}

test("A single Chime v2 receives one ding request", async () => {
    const api = fakeApi([target]);
    assert.equal(await playChime(api, pending), true);
    assert.equal(api.requests.length, 1);
    const [request] = api.requests;
    assert.equal(request.method, "POST");
    assert.match(request.url, /\/chimes\/42\/play_sound$/);
    assert.deepEqual(request.json, { kind: "ding" });
});

for (const [reason, devices] of [
    ["missing", []],
    ["ambiguous", [target, { ...target, id: 43 }]],
    ["unsupported", [{ kind: "chime_pro_v2", id: 44 }]]
]) {
    test("No playback when the target is " + reason, async () => {
        const api = fakeApi(devices);
        assert.equal(await playChime(api, pending), false);
        assert.deepEqual(api.requests, []);
    });
}

test("An inventory timeout prevents later playback", async () => {
    const api = fakeApi([]);
    const inventory = Promise.withResolvers();
    api.fetchRingDevices = () => inventory.promise;
    await assert.rejects(playChime(api, Promise.reject(Error("timeout"))), /timeout/);
    inventory.resolve({ chimes: [target] });
    await inventory.promise;
    assert.deepEqual(api.requests, []);
});

test("The adapter propagates playback failure without issuing a second call", async () => {
    const api = fakeApi([target]);
    api.restClient.request = async options => {
        api.requests.push(options);
        throw Error("unavailable");
    };
    await assert.rejects(playChime(api, pending), /unavailable/);
    assert.equal(api.requests.length, 1);
});
