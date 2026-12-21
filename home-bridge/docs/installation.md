# Installation and startup

[Home Bridge documentation](../README.md#documentation)

## Build and run

The target is a Raspberry Pi 5 running 64-bit Raspberry Pi OS with Node.js
24 and npm. You can try the receiver with curl without a camera or chime.

**Use a trusted test network.** The server accepts unauthenticated HTTP on
all IPv4 interfaces on port 8080. It logs response status codes and event decisions.
Keep it off the public internet and
use fictional data. Do not start a second instance on an occupied port.

From the repository root in a fresh checkout, run these commands.

```sh
cd home-bridge
npm ci
npm run build
npm start
```

- `npm ci` installs the dependencies recorded in [package-lock.json](../package-lock.json).
  It replaces any existing `node_modules/` in this project.
- `npm run build` compiles TypeScript from `src/` into JavaScript in `dist/`.
- `npm start` runs the compiled server in the foreground. After editing the
  source, rebuild and restart your test instance to pick up changes.

Use Ctrl+C to stop the receiver before running standalone Ring commands.
For a fresh setup, [authenticate and identify the devices](ring.md), then
[configure the webhook](unifi.md). Check the [receiver in simulation](testing.md#test-the-receiver)
before enabling physical playback.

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
