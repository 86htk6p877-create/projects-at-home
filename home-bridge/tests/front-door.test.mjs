// Exercise the private mapping, contact stream and both deadlines without a live account.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { test } from "node:test";
import { Location, RingApi } from "ring-client-api";
import { temporaryHome } from "./temp-home.mjs";
import { monitorFrontDoor } from "../dist/integrations/ring/front-door.js";

/** Isolate the private configuration in this test process. */
async function setup(t) {
    const home = await temporaryHome(t);
    const old = process.env.HOME;
    process.env.HOME = home;
    t.after(() => { process.env.HOME = old; });
    const dir = join(home, ".config/home-bridge");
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

test("Only the mapped closed-to-open edge restarts suppression across both cameras", async t => {
    const dir = await setup(t);
    await writeFile(join(dir, "devices.json"), '{"frontDoorSensor":"entry"}');
    await writeFile(join(dir, "ring-refresh-token"), "dummy-token");
    const ready = Promise.withResolvers();
    const stop = Promise.withResolvers();
    const contact = {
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
    process.env.CHIME_CAMERA_IDS = "street,door";
    const { handlePersonCrossing, handleFrontDoorOpened } = await import("../dist/core/controller.js");
    let now = 0;
    t.mock.method(performance, "now", () => now);
    const logs = [];
    t.mock.method(console, "log", line => logs.push(line));
    const watching = monitorFrontDoor(handleFrontDoorOpened, stop.promise);
    try {
        const update = await Promise.race([ready.promise, watching]);
        const cross = (ms, camera, reason) => {
            now = ms;
            handlePersonCrossing(camera);
            assert.ok(logs.at(-1).endsWith(reason), logs.at(-1));
        };
        // Starting open does not imply an exit. A real opening overlaps the cooldown.
        cross(0, "street", "would ring");
        cross(1000, "door", "cooldown active");
        update(false);
        update(true);
        cross(2000, "other", "camera excluded");
        cross(3000, "door", "door recently opened");
        update(true);
        update(false);
        cross(30999, "street", "door recently opened");
        update(true);
        update(false);
        cross(60998, "door", "door recently opened");
        cross(60999, "street", "would ring");
        cross(61000, "door", "cooldown active");
        cross(90999, "door", "would ring");
        update(true);
        cross(92000, "door", "door recently opened");
        update(true);
        update(false);
        cross(120999, "street", "would ring");
    } finally {
        stop.resolve();
        await watching;
    }
    assert.equal(disconnect.mock.callCount(), 1);
});
