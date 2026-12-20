import type { IncomingMessage } from "node:http";
import { MAX_BODY_SIZE_BYTES } from "../config.js";
import { handleLineCrossing, handlePersonCrossing } from "../core/controller.js";
import { readJson } from "../http/request.js";
import { log } from "../utils/logger.js";

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function handleAlarm(payload: unknown): void {
    if (!isRecord(payload) || !isRecord(payload.alarm)) return;
    const { triggers } = payload.alarm;
    if (!Array.isArray(triggers)) return;

    for (const trigger of triggers) {
        if (!isRecord(trigger) || trigger.key !== "line_crossed") continue;
        const event = trigger.sourceEvent;
        if (!isRecord(event) || event.type !== "smartDetectLine") continue;

        const { camera, smartDetectTypes } = event;
        if (typeof camera !== "string" || !camera.trim()) continue;
        if (!Array.isArray(smartDetectTypes) || !smartDetectTypes.includes("person")) continue;

        handlePersonCrossing(camera);
    }
}

export async function handleUnifiRequest(request: IncomingMessage): Promise<boolean> {
    if (request.method === "GET" && request.url === "/unifi/line-crossing") {
        handleLineCrossing();
        return true;
    }

    if (request.method === "POST" && request.url === "/unifi/events") {
        const payload = await readJson(request, MAX_BODY_SIZE_BYTES);
        log("UniFi event received");
        handleAlarm(payload);
        return true;
    }

    return false;
}
