// Loaded only inside the child process that runs the inventory CLI.
import { RingApi, Location } from "ring-client-api";

const scenario = process.env.SCENARIO;
const timer = global.setTimeout;
global.setTimeout = (fn, ms, ...args) => timer(fn, ms === 30_000 ? 100 : ms, ...args);

RingApi.prototype.fetchRingDevices = async function () {
    this.restClient.onRefreshTokenUpdated.next({ newRefreshToken: "private-first" });
    this.restClient.onRefreshTokenUpdated.next({ newRefreshToken: "private-next" });
    if (scenario === "error") throw Error("private-error");
    return {
        chimes: [{ kind: "chime_v2", description: "private-chime" }],
        baseStations: scenario === "none" ? [] : [{ location_id: "private-id" }]
    };
};
RingApi.prototype.fetchRawLocations = async () => [{ location_id: "private-id" }];
Location.prototype.getDevices = async () => {
    if (scenario === "timeout") return new Promise(() => {});
    if (scenario === "offline") throw Error("private-hub");
    const contacts = [true, false, undefined].map(faulted => ({
        deviceType: "sensor.contact", name: "private-name", data: { faulted }
    }));
    return [...contacts, { deviceType: "sensor.motion" }];
};
Location.prototype.disconnect = () => {};
