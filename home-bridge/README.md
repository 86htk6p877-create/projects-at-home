# Home Bridge

Home Bridge receives UniFi Protect camera events on a Raspberry Pi.
The first goal is to sound a second-generation Ring Chime when a person
crosses a virtual line. **Playback defaults to simulation.**

## How it works

UniFi Protect Alarm Manager sends an HTTP request (a webhook) to the Pi when
a camera detects a crossing. The alarm can also send its usual push notification.
Use POST for chime decisions. GET only confirms that a crossing reached the Pi.

[System overview](#runtime-architecture) · [Webhook processing](#webhook-processing) ·
[Chime decisions](#chime-decisions) · [Door state machine](#door-state-machine)

## Project structure

```text
home-bridge/
├── src/
│   ├── cli/
│   │   ├── ring-chime.ts     # Request audible playback
│   │   ├── ring-monitor.ts   # Observe contact transitions
│   │   ├── ring-devices.ts   # Print a one-time device snapshot
│   │   └── ring-auth.ts      # Interactive login and saved-token check
│   ├── index.ts              # Connect the modules and start the server
│   ├── config.ts             # Network, camera and cooldown settings
│   ├── core/
│   │   └── controller.ts     # Decide whether to ring or suppress
│   ├── http/
│   │   ├── server.ts         # HTTP responses and error handling
│   │   └── request.ts        # Limit request size and parse JSON
│   ├── integrations/
│   │   ├── ring/
│   │   │   ├── chime.ts      # Select the target and request playback
│   │   │   ├── credentials.ts # Private refresh token storage
│   │   │   ├── front-door.ts # Track and refresh the mapped contact
│   │   │   ├── session.ts    # Manage authenticated Ring sessions
│   │   │   ├── monitor.ts     # Filter repeated contact readings
│   │   │   └── discovery.ts   # Read chimes, base stations and contacts
│   │   └── unifi.ts          # Match webhook routes and identify crossings
│   └── utils/
│       └── logger.ts         # Add local timestamps to log messages
├── tests/                   # Offline checks and simulated Ring responses
├── AGENTS.md                 # Project engineering instructions
├── README.md                 # Setup and manual checks
├── ROADMAP.md                # Development and verification plan
├── package.json              # Dependencies and npm scripts
├── package-lock.json         # Resolved dependency versions
└── tsconfig.json             # TypeScript compiler settings
```

## Runtime architecture

Two inputs drive the [controller](src/core/controller.ts). A camera crossing
requests a decision. A contact reading updates the door state for that decision.

```mermaid
flowchart TD
    Protect[UniFi Protect] -->|HTTP| Receiver
    Cloud[Ring cloud] <-->|Contact updates and refreshes| Monitor
    subgraph Pi[Raspberry Pi]
        Receiver[Webhook receiver] -->|Person crossing| Controller
        Monitor[Door monitor] -->|Door state| Controller
        Controller -->|Live playback| Adapter[Chime adapter]
    end
    Adapter -->|Motion sound request| Cloud
    Cloud --> Chime[Ring Chime]
```

[Startup](src/index.ts) connects the receiver and door monitor. In live mode
the monitor and chime adapter share one Ring session. Simulation logs the
decision locally.

### Webhook processing

The [HTTP server](src/http/server.ts) passes requests to the
[UniFi handler](src/integrations/unifi.ts). These are the two supported routes.

```mermaid
flowchart TD
    Request[Webhook] -->|GET /unifi/line-crossing| Diagnostic[Log crossing only]
    Request -->|POST /unifi/events| Parse[Read JSON]
    Parse -->|Each trigger| Match{Person crossing with camera ID?}
    Match -->|No| Ignore[Skip this trigger]
    Match -->|Yes| Notify[Send camera ID to controller]
```

The [JSON reader](src/http/request.ts) limits POST bodies to 64 KiB.
HTTP 200 means the bridge processed the request. A request can contain
zero qualifying triggers or several.

### Chime decisions

The controller logs each person crossing and checks the following conditions
in order. The first reason that blocks playback appears in the console.

```mermaid
flowchart TD
    Camera{Camera eligible?} -->|No| Suppress[Log suppression reason]
    Camera -->|Yes| Door{Door suppression active?}
    Door -->|Yes| Suppress
    Door -->|No| Cooldown{Chime cooldown active?}
    Cooldown -->|Yes| Suppress
    Cooldown -->|No| Ready{Simulation or live monitor ready?}
    Ready -->|No| Skip[Log unavailable device]
    Ready -->|Yes| Start[Start shared cooldown]
    Start -->|Default| Simulate[Log simulated ring]
    Start -->|Live| Play[Request motion sound]
```

The [door state machine](#door-state-machine) determines when the door blocks
playback. The [shared cooldown](#shared-chime-cooldown) applies across cameras.

## Live motion chime

Run `LIVE_CHIME=1 npm start` after building to enable audible playback for
this process. Stop standalone Ring commands first. Wait for the front door
monitor to connect. In live mode the receiver skips crossings until the
monitor is ready. Missing configuration or failed startup leaves playback
disabled. An interrupted sensor stream may delay or miss an opening.

Use only on a trusted network. Anyone able to send a matching POST can
trigger playback. Keep the listener private. The bridge checks for one
Chime v2 and requests motion once. HTTP acknowledgement is independent of
Ring acceptance. A failed or timed-out attempt still consumes the cooldown.
Press Ctrl+C and run `npm start` to resume simulation.

## Shared chime cooldown

For POST events, the first eligible person crossing triggers the selected mode.
All cameras share one 30-second window measured from that decision. Later
crossings are logged without extending the window. At exactly 30 seconds
another crossing can ring. Restarting the process clears the cooldown.

Set `CHIME_COOLDOWN_MS` in [config.ts](src/config.ts) and rebuild to change
the duration. By default all cameras qualify. To restrict them, set the
`CHIME_CAMERA_IDS` environment variable before startup to a comma-separated
list of private `sourceEvent.camera` values. An empty list disables ringing.
Keep identifiers out of version control.

Standalone Ring cloud playback has been verified. Fully local control remains unverified.

## Front door suppression

At startup the [door monitor](src/integrations/ring/front-door.ts) reads
`~/.config/home-bridge/devices.json`. Its `frontDoorSensor` field must contain
the permanent Ring contact ID as a string. Keep this file private. A numbered
contact label from discovery is temporary and cannot identify the door reliably.

With a mapping, the receiver uses the saved Ring session. Stop other Ring
commands first and wait for `Front door monitor connected`. Without a mapping,
or if the initial connection fails, HTTP continues with camera filtering and
cooldown in simulation mode only. Restart the receiver after correcting the configuration.

### Door state machine

```mermaid
stateDiagram-v2
    [*] --> Normal : Initially closed
    [*] --> DoorOpen : Initially open
    Normal --> DoorOpen : Open
    DoorOpen --> DoorOpen : Refresh still reports open
    DoorOpen --> ExitCooldown : Close reported or recovered
    ExitCooldown --> DoorOpen : Reopen before expiry
    ExitCooldown --> Normal : 30 seconds after close
```

Normal means the door permits playback. Camera eligibility and the shared
chime cooldown still apply. Set the refresh interval and the exit cooldown
independently in [config.ts](src/config.ts), then rebuild and restart.

An open reading, including the startup snapshot, suppresses playback until
the door closes. A confirmed close starts `DOOR_CLOSE_SUPPRESSION_MS` (30 seconds).
Reopening cancels that countdown. An initial closed reading and duplicates
start no timers. The separate chime cooldown still starts on a playback decision.

While open, the bridge requests a fresh hub device list every 30 seconds
(`DOOR_REFRESH_INTERVAL_MS`). The Ring library feeds the results through
the same contact subscription as normal updates. A recovered close starts
the full exit window at receipt. Unknown readings and failed refreshes
preserve the last known state. A stale hub or loss of connectivity can
therefore leave playback suppressed. A refresh cannot recover a complete
open-close cycle missed between snapshots.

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

## Docker Compose deployment plan

**Design only.** The Pi currently runs the receiver in tmux. The existing
[build and run instructions](#build-and-run) still apply. Track implementation
in the [deployment roadmap](ROADMAP.md#phase-3--unattended-deployment).

### Service boundaries

Start with one Compose service, `bridge`. A Docker image packages the compiled
application and its runtime. A container runs that image. Compose records the
service settings so another Pi can use the same deployment with its own private
configuration.

| Resource | Planned owner and access |
| --- | --- |
| Webhooks | Publish the bridge on the Pi's trusted network interface at the existing TCP port 8080. Keep the UniFi routes unchanged. |
| Ring session | Only the bridge connects to Ring and rotates the token. Keep live playback opt-in. |
| Private state | Mount only the dedicated Home Bridge configuration directory from the Pi into the bridge user's home. |
| Dashboard | Add a separate service in Phase 4. Give it read-only status data over an internal Compose network. Keep Ring files and control operations out of the dashboard. |

Use an ARM64 Node.js 24 build stage with `npm ci` and `npm run build`.
Run `node dist/index.js` directly under an unprivileged user in the runtime
image so Node can handle the existing shutdown signals. Keep TypeScript,
test fixtures and host `node_modules` out of the runtime image.

### Token persistence

A [bind mount](https://docs.docker.com/engine/storage/bind-mounts/) makes a
host directory visible inside a container. Map the Pi's private
`~/.config/home-bridge/` directory to the corresponding path under the
container user's home. Match the host owner's numeric user and group IDs
and set the container home explicitly. Verify directory mode `0700` and
token mode `0600` with disposable files first.

The [token store](src/integrations/ring/credentials.ts) writes a temporary
file and renames it over the old token. This requires a writable directory.
Mounting just the token file would obstruct replacement. Stop the receiver
before using any standalone Ring command against the same directory.

### Startup, recovery and rollback

1. Build a versioned image. Test in simulation with a separate loopback port
   and an empty temporary home. Leave the real configuration unmounted.
   Simulation alone can still contact Ring when a sensor mapping exists.
2. Verify token replacement survives container recreation with a disposable
   directory. Keep the webhook on a trusted network and disable Docker log
   storage during migration to avoid retaining private request details.
3. During a planned handover, stop the tmux receiver, then start the Compose
   service with the private directory and production port. Confirm HTTP
   responses, the initial door reading and the intended playback mode.
4. Use Docker's [restart policy](https://docs.docker.com/engine/containers/start-containers-automatically/)
   `unless-stopped` with Docker enabled at boot. Verify reboot and crash
   recovery separately. A running HTTP listener can coexist with a failed
   Ring connection. Report that condition separately on the dashboard.
5. To roll back, stop the Compose service and confirm it released the port.
   Start the previous receiver from tmux with the current token directory.
   Check the monitor and HTTP response again. Keep the latest rotated token.

After the live bridge is running in Compose, begin [monitoring and dashboard
work](ROADMAP.md#phase-4--monitoring-and-dashboard). Redact private request
details and set retention limits before enabling persistent event logs.

## Build and run

The target is a Raspberry Pi 5 running 64-bit Raspberry Pi OS with Node.js
24 and npm. You can try the receiver with curl without a camera or chime.

**Use a trusted test network.** The server accepts unauthenticated HTTP on
all IPv4 interfaces on port 8080. It logs source addresses and request URLs.
Keep it off the public internet and
use fictional data. Do not start a second instance on an occupied port.

From the repository root in a fresh checkout, run these commands.

```sh
cd home-bridge
npm ci
npm run build
npm start
```

- `npm ci` installs the dependencies recorded in [package-lock.json](package-lock.json).
  It replaces any existing `node_modules/` in this project.
- `npm run build` compiles TypeScript from `src/` into JavaScript in `dist/`.
- `npm start` runs the compiled server in the foreground. After editing the
  source, rebuild and restart your test instance to pick up changes.

## Ring credential checkpoint

Run the [authentication CLI](src/cli/ring-auth.ts) from the Home Bridge directory on the Pi.
Use a private terminal and the same Linux user for both commands. Neither
command starts the receiver or activates devices. Run one exchange at a time
to avoid competing token rotations.

```sh
npm run build
npm run ring:login
npm run ring:verify
```

Login prompts for the Ring email, password and, if requested, a verification
code. Input stays hidden. A successful login replaces the stored refresh token.
Verification runs in a fresh process and contacts Ring using the saved token.
Each successful command saves the latest token. Run verification again to
confirm the replacement works without another interactive sign-in.

The token is plain text in `~/.config/home-bridge/ring-refresh-token`.
The directory and file use owner-only permissions. Keep the file private,
including any temporary files left after an interruption. Never paste a token
into a command, issue or log. If verification fails, check connectivity and
file permissions before repeating login. These commands exit after one
exchange. Stop a receiver using the door monitor before running any Ring CLI
command to avoid competing token updates.

### Token storage and recovery

The [credential store](src/integrations/ring/credentials.ts) writes a private
temporary file, syncs it to storage, renames it over the previous token and
syncs the directory. A reader that detects a detached file reopens the path.

Use local storage on one Pi. On each load or save the store checks the writer
process ID in recognized temporary filenames. It removes files left by exited
writers and preserves files with active or unknown writers, including older
filenames without a process ID.

If the Pi stops after Ring rotates the token but before the replacement reaches
disk, the saved token may be invalid. Try verification first. If Ring rejects
the saved token, repeat the interactive login. Keep credentials and real
webhook payloads out of logs, fixtures and reviews.

## Ring device discovery

After verification, run `npm run ring:devices` from this directory. Run only
one Ring command at a time because each command can rotate the stored token.

The [discovery adapter](src/integrations/ring/discovery.ts) queries Ring for
chime models, Alarm base station counts and reported contact states. It sends
no chime or alarm commands. Output omits device names and identifiers. Keep
the snapshot private because contact states can reveal household activity.

Contact numbers apply only to the current run. A missing reading appears as
`unknown`. If a hub fails to respond, the command flags an incomplete
inventory and exits with a nonzero status. The discovery deadline is 30 seconds.

## Monitor contact sensors

After the credential checkpoint, run `npm run ring:monitor` from this directory.
This is a live Ring session. Keep the output private and avoid running other
Ring commands until the monitor exits. The monitor sends no chime or alarm
commands. It requires a complete Alarm inventory with at least one contact.

The [monitor](src/integrations/ring/monitor.ts) labels each starting state
as `Initial`, then prints `Change` only when the state changes. A missing
reading is `UNKNOWN`. Timestamps are UTC receipt times on the Pi. They cannot
establish the delay from physical movement without a separate time reference.

To identify a contact, use a disarmed system and operate one door at a time.
Watch for the same contact number to report `OPEN` and then `CLOSED`.
Numbers apply to this run only. Press Ctrl+C to unsubscribe, disconnect
and finish saving any rotated credentials. The 30-second discovery deadline
applies to startup only. The standalone monitor never starts suppression.

## Physical chime check

**This command can sound the physical chime.** After building and verifying
credentials, run `npm run ring:chime` when someone is ready to listen.
Run one Ring command at a time. The diagnostic bypasses the webhook receiver
and its cooldown. It requires exactly one chime on the account, a Chime v2.

The [adapter](src/integrations/ring/chime.ts) plays the configured motion
sound without changing device settings. The command accepts no
arguments. Confirm playback by ear. A successful API
response alone cannot verify the sound. The Ring client may retry network
requests. After a timeout, check for delayed playback before trying again.

## Test the receiver

Open another terminal on the same machine. The name `localhost` refers to
that machine. The `-i` option shows the HTTP status and headers.

```sh
curl -i http://localhost:8080/unifi/line-crossing
```

Expect HTTP 200 with body `OK` and a `Line crossing detected` log entry.
This simulates the webhook. To test the camera path, trigger the configured
line-crossing alarm and check both the server log and push notification.

Try a synthetic JSON body, then a deliberately incomplete one. The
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

## Automated checks

Run the following commands from `home-bridge/` on Linux after installing
the [project dependencies](#build-and-run). Both commands build the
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
| [Credential storage](tests/credentials.test.mjs) | Private permissions, recovery before and after replacement, overlapping reads, failed writes and link rejection |
| [Suppression logs](tests/suppression-logs.test.mjs) | Independent expiry messages and door timer resets |
| [Live controller](tests/live-chime.test.mjs) | Readiness, pending playback, failure and suppression |
| [Chime playback](tests/chime.test.mjs) | Simulated target selection, request contents, timeout and failure handling |
| [Door suppression](tests/front-door.test.mjs) | Initial open, missed close recovery, polling cleanup and timer boundaries |
| [Contact monitor](tests/monitor.test.mjs) | Initial states, duplicate updates, independent contacts, unknown readings and cleanup |
| [Device discovery](tests/discovery.test.mjs) | Simulated device states, missing hub, offline hub, timeout, API failure, token updates and output redaction |
| [HTTP receiver](tests/http.test.mjs) | GET routing, unmatched URLs, valid and malformed POST bodies and both sides of the 64 KiB limit |
| [Interactive login](tests/ring-login.py) | Hidden input, two-factor prompts, token rotation across processes and preservation after rejection |

The [temporary home helper](tests/temp-home.mjs) isolates the Node credential
and discovery checks. Login creates its own temporary home. The
[login fixture](tests/fixtures/auth.cjs) replaces Ring HTTP responses and the
[discovery fixture](tests/fixtures/discovery.mjs) simulates the inventory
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
door transitions or camera delivery. The [credential checkpoint](#ring-credential-checkpoint)
and [device discovery](#ring-device-discovery) contact Ring and can rotate
the saved token. Run them separately. See the [testing guidelines](../engineering-standards/STYLE.md#tests)
before adding checks.
