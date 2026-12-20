# Home Bridge roadmap

**First milestone:** Sound a second-generation Ring Chime once when a person
crosses a virtual line, while preserving UniFi push notifications.

The bridge currently logs events. See the [README](README.md) for setup and
manual checks. A checked box covers only the work described on that line.

## 1. Platform bring-up

- [x] Set up a headless Raspberry Pi 5 and migrate to microSD.
- [x] Verify cooling under sustained CPU load without throttling.
- [x] Configure SSH keys, remote development and a persistent tmux session.
- [x] Install Node.js 24 and configure strict TypeScript with source maps.

## 2. HTTP and UniFi integration

- [x] Implement the HTTP receiver with timestamped request logging.
- [x] Exercise GET requests locally and remotely with curl.
- [x] Receive real camera events through `GET /unifi/line-crossing`.
- [x] Implement JSON parsing and a 64 KiB limit for `POST /unifi/events`.
- [x] Verify POST responses with synthetic requests.
- [x] Inspect real UniFi POST events from two cameras privately.
- [ ] Create a sanitized test fixture.

## 3. Engineering foundation

- [x] Document the workflow, coding standards and current receiver behaviour.
- [x] Review files and Git identity, build the receiver and save a local checkpoint.
- [ ] Review direct and transitive dependencies, including Ring's FFmpeg
      tooling. Remove unused packages and evaluate lighter alternatives where
      needed. Rebuild and verify affected hardware functions after changes.

## 4. Modular architecture and refactoring

- [x] Extract logging and configuration into separate modules.
- [x] Separate server creation from startup, then isolate request body handling.
- [x] Replace numeric HTTP status codes with constants from `http-status-codes`.
- [x] Move UniFi request handling into its own integration module.
- [x] Separate JSON syntax errors from unexpected handler failures.
- [ ] Distinguish schema validation errors once the payload format is known.
- [x] Build and manually check GET, POST, unknown URLs and body size boundaries.
- [ ] Verify the refactored GET path with a camera and confirm push notifications.
- [ ] Review files and Git history for private data before requesting publication approval.

## 5. Event processing and security

- [ ] Remove sensitive request details from logs before adding authentication.
- [ ] Implement webhook authentication and test missing and invalid credentials.
- [ ] Validate observed UniFi fields and translate them into typed internal events.
- [ ] Filter for person crossings in the controller and test with a simulated chime.
- [x] Use a monotonic clock for cooldowns. Test two events one second apart
      and events immediately before, at and after cooldown expiry.

## 6. Ring integration

- [x] Discover the second-generation Chime and Alarm base station from the Pi.
- [x] Read a live snapshot of Ring contact sensor states.
- [x] Subscribe to contact updates and distinguish initial readings from transitions.
- [x] Identify the front door contact and save its persistent ID privately.
- [x] Simulate door-open suppression and test the independent 30-second deadlines.
- [ ] Verify door-event timing and suppression during a real exit.
- [x] Store refresh tokens outside version control and keep them out of logs.
- [x] Complete live Ring login with two-factor authentication on the Pi.
- [x] Verify saved-token authentication twice in separate processes.
- [ ] Verify unattended renewal and recovery after a Pi reboot.
- [x] Exercise the standalone chime command adapter with a simulated transport.
- [x] Verify physical chime activation independently of the webhook receiver.
- [ ] Connect the Ring adapter to the controller through the `Chime` interface.
- [ ] Verify a real crossing rings the chime once and preserves push notifications.
- [ ] Test recovery after cloud or network failures.

### Automated regression tests

- [x] Replace the placeholder test script with Node's built-in test runner.
- [x] Test GET success and unmatched routes on an isolated loopback port.
- [x] Test valid and malformed JSON and bodies of 65,535, 65,536 and 65,537 bytes.

## 7. Monitoring and deployment

- [ ] Add persistent event logging with a retention limit.
- [ ] Build a local monitoring dashboard usable from an iPhone.
- [ ] Configure a DHCP reservation and verify connectivity after reboot.
- [ ] Configure automatic startup with systemd and verify restart behaviour.
- [ ] Evaluate Docker and Docker Compose for deployment.

## 8. Fully local operation

- [ ] Investigate whether the Ring Chime supports local control.
- [ ] Evaluate alternative chimes if the current device requires cloud access.
- [ ] Implement a local adapter behind the same `Chime` interface.
- [ ] Verify camera-to-chime operation with internet access disconnected.
