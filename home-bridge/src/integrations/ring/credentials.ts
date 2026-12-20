import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { type FileHandle, mkdir, open, rename, unlink } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

const DIRECTORY_MODE = 0o700;
const DIRECTORY_FLAGS = constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW;
const READ_FLAGS = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK;
const TOKEN_MODE = 0o600;
const DIRECTORY = join(homedir(), ".config", "home-bridge");
const TOKEN_PATH = join(DIRECTORY, "ring-refresh-token");

function validateToken(token: string): string {
    const trimmed = token.trim();
    if (!trimmed) {
        throw new Error("Ring refresh token is empty");
    }
    return trimmed;
}

async function openPrivateDirectory(): Promise<FileHandle> {
    await mkdir(DIRECTORY, { recursive: true, mode: DIRECTORY_MODE });
    const directory = await open(DIRECTORY, DIRECTORY_FLAGS);
    try {
        // mkdir only applies its mode when it creates a new directory.
        await directory.chmod(DIRECTORY_MODE);
        return directory;
    } catch (error) {
        await directory.close();
        throw error;
    }
}

export async function loadRefreshToken(): Promise<string> {
    await using directory = await openPrivateDirectory();
    await using file = await open(TOKEN_PATH, READ_FLAGS);
    const metadata = await file.stat();
    if (!metadata.isFile() || metadata.nlink !== 1) {
        throw new Error("Expected a private, regular Ring token file");
    }
    await file.chmod(TOKEN_MODE);
    return validateToken(await file.readFile("utf8"));
}

export async function saveRefreshToken(token: string): Promise<void> {
    const value = validateToken(token);
    await using directory = await openPrivateDirectory();

    // A same-directory rename makes the complete replacement visible in one step.
    const temporaryPath = `${TOKEN_PATH}.${randomUUID()}.tmp`;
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
