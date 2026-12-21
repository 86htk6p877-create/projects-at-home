// Replay touch sequences without credentials, a live gateway or an iPhone.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

test("Phone links navigate once for a tap and ignore other gestures", () => {
    const handlers = {};
    const visits = [];
    const location = new URL("https://example.invalid/d/bridge-phone-overview/mobile?kiosk");
    location.assign = href => visits.push(href);
    const document = { addEventListener(name, handler) { handlers[name] = handler; } };
    runInNewContext(readFileSync(new URL("../monitoring/mobile-navigation.js", import.meta.url), "utf8"),
        { document, location, URL });
    const href = "/d/bridge-phone-system/mobile?kiosk";
    const finger = { clientX: 90, clientY: 24 };
    const start = { touches: [finger], timeStamp: 0, target: { closest: () => ({href}) } };
    let prevented = 0;
    const end = { touches: [], changedTouches: [finger], timeStamp: 120, cancelable: true,
        preventDefault() { prevented++; } };
    handlers.touchstart(start);
    handlers.touchend(end);
    handlers.touchend(end);
    assert.deepEqual(visits, [location.origin + href]);
    handlers.touchstart(start);
    handlers.touchmove({ touches: [{...finger, clientY: 50}] });
    handlers.touchend(end);
    handlers.touchstart(start);
    handlers.touchstart({...start, touches: [finger, finger]});
    handlers.touchend(end);
    handlers.touchstart(start);
    handlers.touchend({...end, timeStamp: 650});
    handlers.touchstart(start);
    handlers.touchcancel();
    handlers.touchend(end);
    location.pathname = "/d/home-bridge-overview";
    handlers.touchstart(start);
    handlers.touchend(end);
    assert.equal(visits.length, 1);
    assert.equal(prevented, 1);
});
