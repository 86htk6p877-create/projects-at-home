# Testing and diagnostics

[Home Bridge documentation](../README.md#documentation)

## Simulate a visitor

After the [quick start](../README.md#try-it-without-hardware), run this block
from `home-bridge/`. It loads the compiled HTTP server and UniFi handler,
skipping the startup code that connects to Ring. The operating system assigns
a free loopback port. Both requests go to this temporary receiver.

```sh
LIVE_CHIME=0 CHIME_CAMERA_IDS=street,door node --input-type=module <<'JS'
import { once } from "node:events";
import { createHttpServer } from "./dist/http/server.js";
import { handleUnifiRequest } from "./dist/integrations/unifi.js";

const server = createHttpServer(handleUnifiRequest);
server.listen(0, "localhost");
await once(server, "listening");
try {
    const url = `http://localhost:${server.address().port}/unifi/events`;
    for (const camera of ["street", "door"]) {
        const sourceEvent = { camera, type: "smartDetectLine", smartDetectTypes: ["person"] };
        const trigger = { key: "line_crossed", sourceEvent };
        const response = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ alarm: { triggers: [trigger] } })
        });
        if (response.status !== 200 || await response.text() !== "OK") {
            throw new Error("Unexpected webhook response");
        }
    }
} finally {
    server.close();
}
JS
```

Both requests should log `Person crossing detected` and `HTTP 200`. Look for
these two decisions in order among the timestamped messages.

```text
Chime simulation: would ring
Chime suppressed: cooldown active
```

The second camera shares the first camera's [cooldown](architecture.md#shared-chime-cooldown).
The process exits on its own. Running the block again starts a fresh controller.
If a compiled module is missing, check the working directory and run `npm run build`.

## Automated checks

Run the following commands from `home-bridge/` on Linux after installing
the [project dependencies](installation.md#build-and-run). Both commands build the
TypeScript source first. You can leave the live bridge running.

| Command | Requirements | Passing result |
| --- | --- | --- |
| `npm test` | Node.js 24, npm, child processes and local loopback access | Node reports zero failures and exits successfully |
| `npm run test:login` | Same toolchain plus Python 3 and `pexpect` | A `PASS` line and a successful exit |

Run both for credential changes. The login check is separate because it
uses a pseudo-terminal, a simulated terminal that lets the test type input
and check what a user would see. On Raspberry Pi OS the package is
`python3-pexpect`. Check availability with `python3 -c "import pexpect"`.

### What the checks cover

| Test | Behaviour checked |
| --- | --- |
| [Credential storage](../tests/credentials.test.mjs) | Private permissions, recovery before and after replacement, overlapping reads, failed writes and link rejection |
| [Suppression logs](../tests/suppression-logs.test.mjs) | Independent expiry messages and door timer resets |
| [Live controller](../tests/live-chime.test.mjs) | Readiness, pending playback, failure and suppression |
| [Chime playback](../tests/chime.test.mjs) | Simulated target selection, request contents, timeout and failure handling |
| [Door suppression](../tests/front-door.test.mjs) | Initial open, missed close recovery, polling cleanup and timer boundaries |
| [Contact monitor](../tests/monitor.test.mjs) | Initial states, duplicate updates, independent contacts, unknown readings and cleanup |
| [Device discovery](../tests/discovery.test.mjs) | Simulated device states, missing hub, offline hub, timeout, API failure, token updates and output redaction |
| [HTTP receiver](../tests/http.test.mjs) | GET routing, unmatched URLs, valid and malformed POST bodies and both sides of the 64 KiB limit |
| [Interactive login](../tests/ring-login.py) | Hidden input, two-factor prompts, token rotation across processes and preservation after rejection |

The [temporary home helper](../tests/temp-home.mjs) isolates the Node credential
and discovery checks. Login creates its own temporary home. The
[login fixture](../tests/fixtures/auth.cjs) replaces Ring HTTP responses and the
[discovery fixture](../tests/fixtures/discovery.mjs) simulates the inventory
and Alarm hub. Use only fictional values in these files.

The storage check deliberately kills its own child processes during a write.
This verifies process interruption. Power loss on the Pi requires a separate
hardware check. The HTTP check starts a temporary loopback server on an
OS-assigned port. No live device credentials are needed.

### Isolate a failure

Build once, then run the relevant file directly. For example, to repeat
only the discovery checks, run the following from `home-bridge/`.

```sh
npm run build
node --test tests/discovery.test.mjs
```

If the build fails, resolve compiler errors before running individual files
so you do not test stale JavaScript. For `EPERM` errors, check permission to
launch child processes and bind a local socket. For a missing `pexpect`
module, check the Python installation used by the terminal.

The offline suite does not verify live Ring access, physical chime activation,
door transitions or camera delivery. The [credential checkpoint](ring.md#ring-credential-checkpoint)
and [device discovery](ring.md#ring-device-discovery) contact Ring and can rotate
the saved token. Run them separately. See the [testing guidelines](../../engineering-standards/STYLE.md#tests)
before adding checks.

## Container check

After building the image, run the [isolated Docker check](docker.md#build-and-test-the-image).
Then run the [Compose check](docker.md#test-compose-without-hardware) to verify
port publishing and storage across container replacement. These checks are
separate from `npm test` because they require Docker Engine access.

## Hardware checks

Use the [installation guide](installation.md) to start the receiver for
manual checks. See the [deferred hardware checklist](../ROADMAP.md#deferred-hardware-checks)
for outstanding verification.

### Checking the door monitor

For temporary diagnostics, set `TRACE_FRONT_DOOR=1` when starting the receiver.
The console labels every mapped contact update from the Ring library as
initial, changed or duplicate before filtering. A duplicate may reflect an
unrelated device update. Times are local receipt times. Keep these logs private.

Each timed suppression logs its reason at the start and end, even without
another crossing. Reopening cancels the pending door expiry message.
When windows overlap, each end message applies only to the named reason.
The cooldown starts before cloud acknowledgement.

For a live check with the alarm disarmed and tracing enabled, follow these steps.

1. Hold the door open for over 30 seconds. Look for `Requesting Ring contact refresh`
   and a subsequent contact reading. The request log alone only confirms an attempt.
   A qualifying crossing should log `Chime suppressed: door open`.
2. Close the door. Refresh requests should stop. Cross within 30 seconds and
   check for `Chime suppressed: door recently closed`.
3. Reopen before expiry. The old deadline should pass without an end message.
   Close again and wait 30 seconds for `Suppression ended: door recently closed`.
4. Once the independent chime cooldown has also expired, cross again.
   Expect one playback request in live mode or one simulation in default mode.

If a camera event arrives before the cloud door update, the bridge cannot
suppress that earlier crossing.

## Test the receiver

Open another terminal on the same machine. The name `localhost` refers to
that machine. The `-i` option shows the HTTP status and headers.

```sh
curl -i http://localhost:8080/unifi/line-crossing
```

Expect HTTP 200 with body `OK` and a `Line crossing detected` log entry.
This simulates the webhook. To test the camera path, trigger the configured
line-crossing alarm and check both the server log and push notification.

The first POST below checks JSON parsing only. It has no person trigger.
The second POST is deliberately incomplete. The
`--data` option makes curl send a POST request.

```sh
curl -i -H 'Content-Type: application/json' --data '{"test":true}' http://localhost:8080/unifi/events
curl -i -H 'Content-Type: application/json' --data '{' http://localhost:8080/unifi/events
```

| Request | HTTP status | Response body |
| --- | --- | --- |
| GET `/unifi/line-crossing` | 200 | `OK` |
| POST `/unifi/events` with valid JSON up to 65,536 bytes | 200 | `OK` |
| POST with malformed JSON within the limit | 400 | `Invalid JSON` |
| POST exceeding 65,536 bytes | 413 | `Payload too large` |
| Unmatched method or URL | 404 | `Not Found` |
| Unexpected handler failure | 500 | `Internal Server Error` |

URLs must match exactly. A trailing slash or query string produces a 404.
Stop your foreground test server with Ctrl+C.
