/**
 * @file metrics.ts
 * @brief Serve a read-only Prometheus snapshot on an unpublished Docker port.
 *
 * Responsibilities
 * - Export bounded controller labels and Linux host and process measurements.
 *
 * Design considerations
 * - Cache host reads independently of requests. Missing files omit only that metric.
 * - Never serialize identifiers, environment settings or incoming payloads.
 *
 * Dependencies
 * - Node standard library, HTTP status constants, controller and logger.
 */
import { createServer } from "node:http";
import { readFile, statfs } from "node:fs/promises";
import { uptime } from "node:os";
import { StatusCodes } from "http-status-codes";
import { controllerSnapshot } from "./core/controller.js";
import { log } from "./utils/logger.js";

const metricsPort = 9464;
const hostIntervalMs = 5000;
const microsecondsPerSecond = 1_000_000;

/** Linux exposes aggregate CPU ticks and memory available across the whole Pi. */
async function hostMetrics(): Promise<string> {
    const samples = await Promise.allSettled([
        readFile("/proc/stat", "utf8").then(text => {
            // Guest ticks are already included in user and nice.
            const ticks = text.split("\n")[0].trim().split(/\s+/).slice(1, 9).map(Number);
            const total = ticks.reduce((a, b) => a + b);
            return `pi_cpu_ticks_total ${total}\npi_idle_ticks_total ${ticks[3] + ticks[4]}`;
        }),
        readFile("/proc/meminfo", "utf8").then(text =>
            ["MemAvailable", "MemTotal"].map(key => {
                const kib = Number(text.match(new RegExp(`^${key}: +([0-9]+)`, "m"))?.[1]);
                return `pi_${key.toLowerCase()}_bytes ${kib * 1024}`;
            }).join("\n")),
        readFile("/sys/class/thermal/thermal_zone0/temp", "utf8")
            .then(temp => `pi_temperature_celsius ${Number(temp) / 1000}`),
        statfs("/").then(fs => `bridge_disk_available_bytes ${fs.bavail * fs.bsize}\nbridge_disk_size_bytes ${fs.blocks * fs.bsize}`),
        readFile("/proc/net/dev", "utf8").then(text => {
            const interfaces = text.trim().split("\n").slice(2).map(row => row.trim().split(/\s+/))
                .filter(row => row[0] !== "lo:");
            const sum = (column: number) => interfaces.reduce((n, row) => n + Number(row[column]), 0);
            return `bridge_received_bytes_total ${sum(1)}\nbridge_sent_bytes_total ${sum(9)}`;
        })
    ]);
    return samples.flatMap(sample => sample.status === "fulfilled" ? [sample.value] : []).join("\n");
}

/** Export only fixed decision strings. Counters start at zero on each process start. */
export function bridgeMetrics(): string {
    const s = controllerSnapshot();
    const cpu = process.cpuUsage();
    return [
        `bridge_mode{state="${s.mode}"} 1`,
        `bridge_door{state="${s.contact}"} 1`,
        `bridge_last_decision{state="${s.lastDecision}"} 1`,
        `bridge_door_seconds ${s.door}`,
        `bridge_cooldown_seconds ${s.cooldown}`,
        `bridge_crossings_total ${s.crossings}`,
        `bridge_door_changes_total ${s.doorChanges}`,
        ...Array.from(s.suppressed, ([reason, count]) => `bridge_suppressed_total{reason="${reason}"} ${count}`),
        ...Object.entries(s.outcomes).map(([result, count]) => `bridge_playback_total{result="${result}"} ${count}`),
        `bridge_cpu_seconds_total ${(cpu.user + cpu.system) / microsecondsPerSecond}`,
        `bridge_rss_bytes ${process.memoryUsage.rss()}`,
        `bridge_uptime_seconds ${process.uptime()}`,
        `pi_uptime_seconds ${uptime()}`
    ].join("\n");
}

/** A listener failure leaves webhook processing running. Reading age includes duplicates. */
export function startMetrics() {
    let monitor = "No reading";
    let lastReading: number | undefined;
    let host = "";
    const refresh = async () => { host = await hostMetrics(); };
    void refresh();
    const timer = setInterval(refresh, hostIntervalMs).unref();
    const server = createServer((req, res) => {
        if (req.method !== "GET" || req.url !== "/metrics") {
            res.writeHead(StatusCodes.NOT_FOUND).end();
            return;
        }
        const age = lastReading === undefined ? "" : `bridge_reading_age_seconds ${process.uptime() - lastReading}`;
        res.writeHead(StatusCodes.OK, { "Content-Type": "text/plain; version=0.0.4" });
        res.end(`${bridgeMetrics()}\nbridge_monitor{state="${monitor}"} 1\n${age}\n${host}\n`);
    });
    server.on("error", () => {
        clearInterval(timer);
        log("Metrics listener unavailable");
    });
    server.on("close", () => clearInterval(timer));
    server.listen(metricsPort, "0.0.0.0");
    return {
        server,
        observe(state: "open" | "closed" | "unknown") {
            monitor = state === "unknown" ? "Unknown reading" : "Subscribed";
            lastReading = process.uptime();
        },
        retrying() { monitor = "Reconnecting"; },
        offline() { monitor = "Stopped"; }
    };
}
