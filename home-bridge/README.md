# Home Bridge

Home Bridge receives UniFi Protect camera events on a Raspberry Pi.
The first goal is to sound a second-generation Ring Chime when a person
crosses a virtual line. **The bridge currently logs events only.**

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
│   │   │   ├── credentials.ts # Private refresh token storage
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
The dashed arrow shows the planned connection to the physical chime.

```mermaid
flowchart TD
    Protect[UniFi Protect] --> Server[HTTP server]
    Server --> Handler[UniFi webhook handler]
    Handler -->|GET /unifi/line-crossing| Diagnostic[Log crossing only]
    Handler -->|POST /unifi/events| Parse[Parse JSON and inspect triggers]
    Parse -->|Each person crossing| Log[Log person crossing]
    Log --> Camera{Camera eligible for chime?}
    Camera -->|No| Excluded[Log camera exclusion]
    Camera -->|Yes| Cooldown{Shared cooldown active?}
    Cooldown -->|Yes| Suppress[Log cooldown suppression]
    Cooldown -->|No| Start[Start 30-second cooldown]
    Start --> Simulate[Log simulated ring]
    Start -.-> Ring["Ring Chime (planned)"]
```

## Shared chime cooldown

For POST events, the first eligible person crossing logs a simulated ring.
All cameras share one 30-second window measured from that decision. Later
crossings are logged without extending the window. At exactly 30 seconds
another crossing can ring. Restarting the process clears the cooldown.

Set `CHIME_COOLDOWN_MS` in [config.ts](src/config.ts) and rebuild to change
the duration. By default all cameras qualify. To restrict them, set the
`CHIME_CAMERA_IDS` environment variable before startup to a comma-separated
list of private `sourceEvent.camera` values. An empty list disables ringing.
Keep identifiers out of version control.

Ring cloud activation and fully local control remain unverified.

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
exchange. The running receiver does not yet renew credentials.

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

From the Home Bridge directory, run `npm test` to build and run the retained
credential recovery, discovery and webhook checks with Node’s test runner.
The tests use temporary home directories, child processes and a loopback
port assigned by the OS. They target Linux and need no real account or hardware.
The interruption checks deliberately terminate their own test processes.

Run `npm run test:login` separately to exercise hidden prompts and token
rotation against simulated responses. This terminal check uses Python 3
and the `pexpect` module (Debian package `python3-pexpect`).

See the [project guidelines](AGENTS.md) before contributing.
