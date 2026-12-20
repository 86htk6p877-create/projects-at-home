/**
 * @file credentials.ts
 * @brief Persist Ring refresh tokens across application restarts.
 *
 * Responsibilities
 * - Load and replace tokens, enforce private permissions and remove abandoned
 *   writes.
 *
 * Design considerations
 * - Use local Linux storage. Retry detached reads and sync replacements. Keep
 *   plaintext credentials out of logs and version control.
 *
 * Dependencies
 * - Node.js filesystem, paths, home directory and UUID generation.
 */

import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { type FileHandle, mkdir, open, readdir, rename, unlink } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

const DIRECTORY_MODE = 0o700;
const DIRECTORY_FLAGS = constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW;
const READ_FLAGS = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK;
const TOKEN_MODE = 0o600;
const DIRECTORY = join(homedir(), ".config", "home-bridge");
const TOKEN_PATH = join(DIRECTORY, "ring-refresh-token");

const TEMP_FILE = /^ring-refresh-token\.([1-9]\d{0,8})\.[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\.tmp$/;
const MAX_READ_ATTEMPTS = 3;

/** Strip surrounding whitespace and reject blank tokens before replacing a usable file. */
function validateToken(token: string): string {
    const trimmed = token.trim();
    if (!trimmed) {
        throw new Error("Ring refresh token is empty");
    }
    return trimmed;
}

/** A missing process confirms exit. Treat inaccessible or reused process IDs as active. */
function writerHasExited(pid: number): boolean {
    try {
        // Signal zero checks existence without interrupting the writer.
        process.kill(pid, 0);
        return false;
    } catch (error) {
        return error instanceof Error && "code" in error && error.code === "ESRCH";
    }
}

/** Delete only recognized temporary files whose writer has exited on this host. */
async function removeAbandonedWrites(): Promise<void> {
    for (const entry of await readdir(DIRECTORY, { withFileTypes: true })) {
        const match = TEMP_FILE.exec(entry.name);
        if (!entry.isFile() || !match || !writerHasExited(Number(match[1]))) continue;
        try {
            await unlink(join(DIRECTORY, entry.name));
        } catch (error) {
            // Another reader may have removed the same abandoned file.
            if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) {
                throw error;
            }
        }
    }
}

/** Prepare owner-only storage and recover interrupted writes. The caller closes the handle. */
async function openPrivateDirectory(): Promise<FileHandle> {
    await mkdir(DIRECTORY, { recursive: true, mode: DIRECTORY_MODE });
    const directory = await open(DIRECTORY, DIRECTORY_FLAGS);
    try {
        // mkdir only applies its mode when it creates a new directory.
        await directory.chmod(DIRECTORY_MODE);
        await removeAbandonedWrites();
        return directory;
    } catch (error) {
        await directory.close();
        throw error;
    }
}

/** Read a private regular file. Retry a detached handle and reject missing, linked or empty tokens. */
export async function loadRefreshToken(): Promise<string> {
    await using directory = await openPrivateDirectory();
    for (let attempt = 0; attempt < MAX_READ_ATTEMPTS; attempt++) {
        await using file = await open(TOKEN_PATH, READ_FLAGS);
        const metadata = await file.stat();
        if (!metadata.isFile() || metadata.nlink > 1) {
            throw new Error("Expected a private, regular Ring token file");
        }
        // A rename can detach our open file before stat. Reopen the current path.
        if (metadata.nlink === 0) continue;
        await file.chmod(TOKEN_MODE);
        return validateToken(await file.readFile("utf8"));
    }
    throw new Error("Ring token changed repeatedly during read");
}

/** Replace the token atomically. A directory sync failure can occur after replacement. */
export async function saveRefreshToken(token: string): Promise<void> {
    const value = validateToken(token);
    await using directory = await openPrivateDirectory();

    // A same-directory rename makes the complete replacement visible in one step.
    const temporaryPath = `${TOKEN_PATH}.${process.pid}.${randomUUID()}.tmp`;
    await using file = await open(temporaryPath, "wx", TOKEN_MODE);
    try {
        await file.writeFile(value, "utf8");
        await file.sync();
        await rename(temporaryPath, TOKEN_PATH);
    } catch (error) {
        try {
            await unlink(temporaryPath);
        } catch (cleanupError) {
            throw new AggregateError([error, cleanupError], "Ring token update and cleanup failed");
        }
        throw error;
    }

    // Persist the new directory entry as well as the token contents.
    await directory.sync();
}
