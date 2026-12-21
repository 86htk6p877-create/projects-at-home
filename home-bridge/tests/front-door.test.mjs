// Exercise the private mapping, contact stream and both deadlines without a live account.
import assert from "node:assert/strict";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { after, test } from "node:test";
import { Location, RingApi } from "ring-client-api";
import { temporaryHome } from "./temp-home.mjs";

// The credential store resolves HOME once at import. Keep that same private
// home for the lifetime of this test process, resetting its files per test.
const home = await temporaryHome({ after });
process.env.HOME = home;
process.env.CHIME_CAMERA_IDS = "street,door";
process.env.LIVE_CHIME = "0";
const { monitorFrontDoor } = await import("../dist/integrations/ring/front-door.js");

/** Isolate the private configuration in this test process. */
async function setup(t) {
    const dir = join(home, ".config/home-bridge");
    t.after(() => rm(dir, { recursive: true, force: true }));
    await mkdir(dir, { recursive: true });
    return dir;
}

test("Absent mapping needs no credentials and invalid mapping fails before authentication", async t => {
    const dir = await setup(t);
    const stopped = Promise.resolve();
    await monitorFrontDoor(assert.fail, stopped);
    await writeFile(join(dir, "devices.json"), '{"frontDoorSensor":42}');
    await assert.rejects(monitorFrontDoor(assert.fail, stopped), /Invalid front door mapping/);
});

test("A mapped open contact stays suppressed until a confirmed close plus 30 seconds", async t => {
    const dir = await setup(t);
    await writeFile(join(dir, "devices.json"), '{"frontDoorSensor":"entry"}');
    await writeFile(join(dir, "ring-refresh-token"), "dummy-token");
    const ready = Promise.withResolvers();
    const stop = Promise.withResolvers();
    t.mock.timers.enable({ apis: ["setInterval"] });
    const requestList = t.mock.fn(async () => { throw new Error("offline"); });
    const contact = {
        location: { requestList }, assetId: "hub",
        zid: "entry", deviceType: "sensor.contact", data: { faulted: true },
        onData: {
            subscribe(listener) {
                listener(contact.data);
                ready.resolve(faulted => listener({ faulted }));
                return { unsubscribe() {} };
            }
        }
    };
    t.mock.method(RingApi.prototype, "fetchRingDevices", async () => ({
        chimes: [], baseStations: [{ location_id: "sample" }]
    }));
    t.mock.method(RingApi.prototype, "fetchRawLocations", async () => [{ location_id: "sample" }]);
    t.mock.method(Location.prototype, "getDevices", async () => [contact, {
        zid: "other", deviceType: "sensor.contact", data: { faulted: false }
    }]);
    const disconnect = t.mock.method(Location.prototype, "disconnect", () => {});
    const { handlePersonCrossing, handleFrontDoorState } = await import("../dist/core/controller.js");
    let now = 0;
    t.mock.method(performance, "now", () => now);
    const logs = [];
    t.mock.method(console, "log", line => logs.push(line));
    process.env.TRACE_FRONT_DOOR = "1";
    const watching = monitorFrontDoor(handleFrontDoorState, stop.promise);
    try {
        const update = await Promise.race([ready.promise, watching]);
        const cross = (ms, camera, reason) => {
            now = ms;
            handlePersonCrossing(camera);
            assert.ok(logs.at(-1).endsWith(reason), logs.at(-1));
        };
        cross(0, "street", "door open");
        cross(1000, "other", "camera excluded");
        t.mock.timers.tick(30000);
        assert.deepEqual(requestList.mock.calls[0].arguments, ["DeviceInfoDocGetList", "hub"]);
        await Promise.resolve();
        assert.match(logs.at(-1), /refresh failed/);
        cross(45000, "door", "door open");
        update(false);
        update(false);
        update(true);
        assert.deepEqual(logs.filter(line => line.includes("Ring contact received: "))
            .map(line => line.split("Ring contact received: ")[1]), [
            "open (initial)", "closed (changed)", "closed (duplicate)", "open (changed)"
        ]);
        assert.equal(logs.filter(line => line.endsWith("Front door closed")).length, 1);
        update(undefined);
        cross(80000, "door", "door open");
        // A missed close is recovered when the hub list refresh emits a closed reading.
        requestList.mock.mockImplementation(async () => update(false));
        t.mock.timers.tick(30000);
        cross(109999, "street", "door recently closed");
        update(false);
        cross(110000, "street", "would ring");
        cross(111000, "door", "cooldown active");
        t.mock.timers.tick(60000);
        assert.equal(requestList.mock.callCount(), 2);
        update(true);
    } finally {
        stop.resolve();
        await watching;
    }
    t.mock.timers.tick(60000);
    assert.equal(requestList.mock.callCount(), 2);
    assert.equal(disconnect.mock.callCount(), 1);
});
