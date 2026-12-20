// Intercept the CLI's Ring calls before authentication or physical playback.
import { RingApi } from "ring-client-api";

RingApi.prototype.fetchRingDevices = async function () {
    this.restClient.request = async request => {
        if (request.json.kind !== "motion") throw new Error("Unexpected sound");
        console.log("Simulated motion request");
    };
    return { chimes: [{ id: 42, kind: "chime_v2" }] };
};
