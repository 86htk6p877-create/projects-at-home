/**
 * @file ring-auth.ts
 * @brief Run one Ring login or saved-token verification.
 *
 * Responsibilities
 * - Collect hidden input when needed and persist the latest refresh token.
 *
 * Design considerations
 * - Run one exchange at a time. Library errors may expose account details, so
 *   report only the failed step.
 *
 * Dependencies
 * - Node.js terminal streams, Ring REST client and credential store.
 */

import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { RingRestClient } from "ring-client-api/rest-client";
import { useLogger } from "ring-client-api/util";
import { loadRefreshToken, saveRefreshToken } from "../integrations/ring/credentials.js";

// Ring errors may include account details. Report only the failed step.
useLogger({ logInfo() {}, logError() {} });

/** Read a nonempty value without terminal echo. Preserve password whitespace. */
async function promptHidden(label: string): Promise<string> {
    if (!process.stdin.isTTY || !process.stdout.isTTY) {
        throw new Error("An interactive terminal is required");
    }

    // Discard terminal echo while preserving whitespace in passwords.
    const output = new Writable({
        write(_chunk, _encoding, done) {
            done();
        }
    });
    const reader = createInterface({ input: process.stdin, output, terminal: true });
    try {
        process.stdout.write(label);
        const value = await reader.question("");
        if (!value) throw new Error("Missing input");
        return value;
    } finally {
        reader.close();
        process.stdout.write("\n");
    }
}

/** Exchange credentials, prompt for a second factor only during login and always close the client. */
async function authenticate(client: RingRestClient, interactive: boolean): Promise<string> {
    try {
        const auth = await client.getCurrentAuth();
        return auth.refresh_token;
    } catch (error) {
        if (!interactive || !client.using2fa) throw error;
        const code = await promptHidden("Ring verification code (hidden): ");
        const auth = await client.getAuth(code.trim());
        return auth.refresh_token;
    } finally {
        client.close();
    }
}

/** Persist the returned token before reporting success. Report failures without account details. */
async function main(): Promise<void> {
    const mode = process.argv[2];
    if (mode !== "login" && mode !== "verify") {
        throw new Error("Expected login or verify");
    }

    const interactive = mode === "login";
    let failure = interactive
        ? "Enter your Ring credentials in an interactive terminal."
        : "Cannot load the saved token. Check permissions or run npm run ring:login.";
    try {
        const credentials = interactive
            ? {
                email: (await promptHidden("Ring email (hidden): ")).trim(),
                password: await promptHidden("Ring password (hidden): ")
            }
            : { refreshToken: await loadRefreshToken() };

        failure = "Ring authentication failed. Check connectivity and credentials.";
        const token = await authenticate(new RingRestClient(credentials), interactive);

        failure = "Ring authenticated but token storage failed. Check permissions and disk space.";
        await saveRefreshToken(token);
        console.log(interactive
            ? "Ring login succeeded. Refresh token saved."
            : "Ring accepted the saved token. Updated token saved.");
    } catch {
        console.error(failure);
        process.exitCode = 1;
    }
}

await main();
