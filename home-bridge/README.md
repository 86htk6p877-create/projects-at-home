# Home Bridge

Home Bridge receives UniFi Protect camera events on a Raspberry Pi.
The first goal is to sound a second-generation Ring Chime when a person
crosses a virtual line. **The bridge currently logs events only.**

## How it works

A webhook is an HTTP request sent when an event occurs. In the verified
setup, a camera triggers a UniFi Protect alarm on a UNVR Instant. Alarm
Manager sends a GET request to the bridge and retains its existing push
notification action. The bridge logs the detection and replies with `OK`.

The [TypeScript receiver](src/index.ts) uses Node's built-in HTTP server.
Real camera events have reached the GET endpoint. The POST handler parses
JSON, but the actual UniFi POST format still needs verification.

Future work includes validating events, filtering repeat detections and
testing Ring cloud control. Support for fully local chime control is unknown.

## Build and run

The target is a Raspberry Pi 5 running 64-bit Raspberry Pi OS with Node.js
24 and npm. You can try the receiver with curl without a camera or chime.

**Use a trusted test network.** The server accepts unauthenticated HTTP on
all IPv4 interfaces on port 8080. It logs source addresses, request URLs
and complete parsed POST payloads. Keep it off the public internet and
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

URLs must match exactly. A trailing slash or query string produces a 404.
Stop your foreground test server with Ctrl+C.

These checks are manual. The test script in [package.json](package.json)
is a placeholder. See the [project guidelines](AGENTS.md) before contributing.
