// Keep child processes away from the developer's Ring credentials.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** Remove only the directory created for this test, even on assertion failure. */
export async function temporaryHome(t) {
    const home = await mkdtemp(join(tmpdir(), "home-bridge-"));
    t.after(() => rm(home, { recursive: true, force: true }));
    return home;
}
