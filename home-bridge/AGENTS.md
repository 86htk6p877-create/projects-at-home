# Home Bridge

Follow the [repository instructions](../AGENTS.md) and both shared guides.

The first goal is to sound a second-generation Ring Chime when UniFi Protect
reports a person crossing a virtual line. Target Raspberry Pi 5 running
Raspberry Pi OS on ARM64, Node.js 24 and strict TypeScript with ES modules.

## Preserve the working integration

- Real camera events from a UNVR Instant have reached the bridge on port
  8080. Preserve `GET /unifi/line-crossing`, its detection log and the
  HTTP 200 response with body `OK`. Keep UniFi push notifications enabled.
- Coordinate before restarting the live bridge or changing alarm settings.
  Run automated HTTP tests on a separate loopback port assigned by the OS.
- `POST /unifi/events` accepts JSON up to 64 KiB. Verify the actual UniFi
  payload format before defining its schema. Use sanitized test fixtures.
- The receiver currently logs URLs and POST bodies. Keep credentials out
  of requests during testing and address logging before adding authentication.

## Design decisions

- Introduce modules incrementally. Separate HTTP transport, configuration,
  vendor integrations and application decisions.
- Use `http-status-codes` when replacing numeric HTTP response codes.
- Validate external data at runtime before translating it into typed events.
  Keep parsing, validation and application failures distinct.
- Test cooldown logic with a monotonic clock. Include two detections one
  second apart, a sequence observed with real hardware.
- Verify second-generation Chime support before adopting `ring-client-api`.
  Test cloud activation independently. Keep Ring communication behind a
  device-independent `Chime` interface. Local control remains unverified.

## Verification

Run `npm run build` from this directory after code changes. Edit TypeScript
in `src/` and treat `dist/` as generated output. Check the test script in
`package.json` before relying on `npm test`. Report automated checks and
live hardware observations separately.
