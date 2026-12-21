# Home Bridge

Home Bridge receives UniFi Protect camera events on a Raspberry Pi.
The first goal is to sound a second-generation Ring Chime when a person
crosses a virtual line. **Playback defaults to simulation.**

## How it works

A webhook is an HTTP request sent when an event occurs. In the verified
setup, a camera triggers a UniFi Protect alarm on a UNVR Instant. Alarm
Manager sends a GET request to the bridge and retains its existing push
notification action. The bridge logs the detection and replies with `OK`.

[Startup](src/index.ts) connects the [HTTP server](src/http/server.ts) to
the [UniFi handler](src/integrations/unifi.ts). The handler forwards line
crossings to the [controller](src/core/controller.ts) and uses the bounded
[JSON reader](src/http/request.ts) for POST requests. Both routes have received real
camera events. GET remains diagnostic because it carries no camera or object type.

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
│   │   │   ├── front-door.ts # Detect openings of the mapped contact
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

The UniFi handler checks each POST trigger independently and forwards the
camera ID for each person crossing to the controller. An HTTP 200 response
confirms the request was processed, even if no trigger qualified.
All cameras are eligible by default. If `CHIME_CAMERA_IDS` is set, only
cameras on that list can trigger the chime.
The receiver can share its Ring session with the motion chime.

```mermaid
flowchart TD
    Protect[UniFi Protect] --> Server[HTTP server]
    Server --> Handler[UniFi webhook handler]
    Handler -->|GET /unifi/line-crossing| Diagnostic[Log crossing only]
    Handler -->|POST /unifi/events| Parse[Parse JSON and inspect triggers]
    Parse -->|Each person crossing| Log[Log person crossing]
    Log --> Camera{Camera eligible for chime?}
    Camera -->|No| Excluded[Log camera exclusion]
    Camera -->|Yes| ExitWindow{Door suppression active?}
    Contact[Front door opens] --> Reset[Restart 30-second exit window]
    Reset -.->|Updates deadline| ExitWindow
    ExitWindow -->|Yes| Skip[Log recent door opening]
    ExitWindow -->|No| Cooldown{Shared cooldown active?}
    Cooldown -->|Yes| Suppress[Log cooldown suppression]
    Cooldown -->|No| Ready{Simulation or live monitor ready?}
    Ready -->|No| SkipLive[Skip playback]
    Ready -->|Yes| Start[Start 30-second cooldown]
    Start -->|Default| Simulate[Log simulated ring]
    Start -->|Live| Ring[Request motion sound]
```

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

A closed-to-open transition starts `DOOR_OPEN_SUPPRESSION_MS` (30 seconds)
when the Pi receives the update. An initial open reading, duplicate update or
door closing leaves the deadline unchanged. Reopening restarts the window.
Crossings remain logged. The first matching reason wins in this order:
camera exclusion, recent door opening, then chime cooldown. Only a playback decision
starts the cooldown. Both timers reset when the receiver restarts.

Each timed suppression logs its reason at the start and end, even without
another crossing. Reopening replaces the pending door expiry message.
When windows overlap, each end message applies only to the named reason.
The cooldown starts before cloud acknowledgement.

For a live check with the alarm disarmed, open the door and cross the camera
line. Expect `Chime suppressed: door recently opened`. Cross again after both
windows expire and expect one ring in the selected mode. If the camera event arrives before
the cloud door update, the bridge cannot suppress that earlier crossing.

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
| [Door suppression](tests/front-door.test.mjs) | Sensor selection, reopening, reason priority and exact timer boundaries |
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
