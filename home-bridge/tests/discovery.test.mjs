// Run the compiled discovery command against the five retained Ring scenarios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { temporaryHome } from "./temp-home.mjs";

for (const scenario of ["normal", "none", "offline", "timeout", "error"]) {
    test("Ring discovery: " + scenario, async t => {
        const home = await temporaryHome(t);
        const directory = join(home, ".config/home-bridge");
        await mkdir(directory, { recursive: true });
        const path = join(directory, "ring-refresh-token");
        await writeFile(path, "private-test");
        const result = spawnSync(process.execPath, [
            "--import", "./tests/fixtures/discovery.mjs", "dist/cli/ring-devices.js"
        ], {
            env: { HOME: home, PATH: process.env.PATH, SCENARIO: scenario },
            encoding: "utf8", timeout: 9000
        });
        assert.ifError(result.error);
        const output = result.stdout + result.stderr;
        assert.doesNotMatch(output, /private-/);
        assert.equal(await readFile(path, "utf8"), "private-next");
        assert.equal(result.status, ["offline", "timeout", "error"].includes(scenario) ? 1 : 0);
        if (scenario === "normal") {
            for (const text of ["Chime v2", "1: open", "2: closed", "3: unknown", "reported: 3"]) {
                assert.ok(output.includes(text), text);
            }
        }
    });
}
