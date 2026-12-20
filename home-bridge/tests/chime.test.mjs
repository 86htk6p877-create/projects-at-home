// Exercise the real RingChime request builder with a recording transport.
// No account credentials, network calls or physical playback are involved.
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { temporaryHome } from "./temp-home.mjs";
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

test("A single Chime v2 receives one motion request", async () => {
    const api = fakeApi([target]);
    assert.equal(await playChime(api, pending), true);
    assert.equal(api.requests.length, 1);
    const [request] = api.requests;
    assert.equal(request.method, "POST");
    assert.match(request.url, /\/chimes\/42\/play_sound$/);
    assert.deepEqual(request.json, { kind: "motion" });
});

test("npm run ring:chime requests motion without arguments", async t => {
    const home = await temporaryHome(t);
    const directory = join(home, ".config/home-bridge");
    await mkdir(directory, { recursive: true });
    await writeFile(join(directory, "ring-refresh-token"), "dummy-token");
    const result = spawnSync("npm", ["run", "ring:chime"], {
        env: { HOME: home, PATH: process.env.PATH, NODE_OPTIONS: "--import=./tests/fixtures/chime.mjs" },
        encoding: "utf8", timeout: 10_000
    });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.match(/Simulated motion request/g)?.length, 1);
});

for (const args of [["motion"], ["ding"], ["motion", "extra"]]) {
    test("Reject invalid playback arguments before login: " + JSON.stringify(args), async t => {
        const home = await temporaryHome(t);
        const result = spawnSync(process.execPath, ["dist/cli/ring-chime.js", ...args], {
            env: { HOME: home }, encoding: "utf8", timeout: 10_000
        });
        assert.ifError(result.error);
        assert.equal(result.status, 1);
        assert.equal(result.stderr.trim(), "Usage: npm run ring:chime");
    });
}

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
