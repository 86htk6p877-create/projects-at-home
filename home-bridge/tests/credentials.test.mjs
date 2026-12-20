// Run the retained interruption and race checks in disposable child processes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { link, readdir, stat, symlink, unlink, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { temporaryHome } from "./temp-home.mjs";

test("Ring token recovery, concurrent replacement and link protection", async t => {
    const home = await temporaryHome(t);
    const directory = join(home, ".config/home-bridge");
    const token = join(directory, "ring-refresh-token");

    /** Isolate filesystem fault injection and deliberate process termination. */
    function run(code, signal = null) {
        const result = spawnSync(process.execPath, ["--input-type=module"], {
            input: `
                import { loadRefreshToken as load, saveRefreshToken as save }
                    from "./dist/integrations/ring/credentials.js";
                import fs from "node:fs/promises";
                import { syncBuiltinESMExports } from "node:module";
                import assert from "node:assert/strict";
                ${code}
            `,
            env: { HOME: home }, encoding: "utf8", timeout: 10_000
        });
        assert.ifError(result.error);
        assert.equal(result.signal, signal);
        assert.equal(result.status, signal ? null : 0, result.stderr);
        assert.equal(result.stdout + result.stderr, "");
    }

    run('await assert.rejects(load(), { code: "ENOENT" }); await save("old");');
    assert.equal((await stat(token)).mode & 0o777, 0o600);
    assert.equal((await stat(directory)).mode & 0o777, 0o700);

    const keep = join(directory, "other.tmp");
    const live = `${token}.${process.pid}.${randomUUID()}.tmp`;
    await writeFile(keep, "");
    await writeFile(live, "");
    const original = (await readdir(directory)).sort();
    run(`
        fs.rename = async () => process.kill(process.pid, "SIGKILL");
        syncBuiltinESMExports();
        await save("lost");
    `, "SIGKILL");
    assert.equal((await readdir(directory)).length, original.length + 1);
    run('assert.equal(await load(), "old");');
    assert.deepEqual((await readdir(directory)).sort(), original);

    run(`
        const open = fs.open;
        let once = true;
        fs.open = async (...args) => {
            const file = await open(...args);
            if (once && args[0].endsWith("ring-refresh-token")) {
                once = false;
                await save("new");
                assert.equal((await file.stat()).nlink, 0);
            }
            return file;
        };
        syncBuiltinESMExports();
        assert.equal(await load(), "new");
    `);
    run(`
        fs.rename = async () => { throw Error("fault"); };
        syncBuiltinESMExports();
        await assert.rejects(save("oops"), /fault/);
        assert.equal(await load(), "new");
    `);
    assert.deepEqual((await readdir(directory)).sort(), original);
    run(`
        const rename = fs.rename;
        fs.rename = async (...args) => {
            await rename(...args);
            process.kill(process.pid, "SIGKILL");
        };
        syncBuiltinESMExports();
        await save("saved");
    `, "SIGKILL");
    run('assert.equal(await load(), "saved"); await assert.rejects(save(" "));');
    await link(token, join(directory, "linked"));
    run("await assert.rejects(load(), /regular/);");
    await unlink(token);
    await symlink(keep, token);
    run('await assert.rejects(load(), { code: "ELOOP" });');
});
