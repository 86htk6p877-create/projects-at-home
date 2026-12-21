# Home Bridge roadmap

**First milestone:** Sound a second-generation Ring Chime once when a person
crosses a virtual line, while preserving UniFi push notifications.

The bridge supports simulated and live motion chimes. See the [README](README.md)
for setup and manual checks. A checked box covers only the work described on that line.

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
- [ ] Create a sanitized fixture from an observed payload. The current
      simulation uses a minimal synthetic event.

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
- [ ] Distinguish a malformed alarm structure from a valid alarm with no
      qualifying triggers. Both currently return HTTP 200 for valid JSON.
- [x] Build and manually check GET, POST, unknown URLs and body size boundaries.
- [ ] Verify the refactored GET path with a camera and confirm push notifications.
- [ ] Review files and Git history for private data before requesting publication approval.

## 5. Event processing and security

- [x] Remove sensitive request details from logs before adding authentication.
- [ ] Verify how UniFi Protect Alarm Manager sends credentials when its
      authentication option is enabled for `POST /unifi/events`. Confirm the
      authentication scheme and transport requirements with disposable data.
- [ ] Authenticate UniFi POST requests before processing triggers. Store
      credentials outside Git and the Docker image. Keep them out of URLs and
      logs. Preserve the diagnostic GET route and existing push notifications.
- [ ] Test valid, missing and invalid POST credentials with synthetic events.
      Verify rejected requests cannot ring the chime or start a cooldown.
      Confirm delivery from a real alarm during a hardware test window.
- [x] Match person line crossings in the UniFi handler and pass qualifying
      camera IDs to the controller. Test simulated playback and cooldown.
- [ ] Define a typed internal crossing event if the controller needs more
      than the camera ID. Keep UniFi field names in the integration.
- [x] Use a monotonic clock for cooldowns. Test two events one second apart
      and events immediately before, at and after cooldown expiry.

## 6. Ring integration

- [x] Discover the second-generation Chime and Alarm base station from the Pi.
- [x] Read a live snapshot of Ring contact sensor states.
- [x] Subscribe to contact updates and distinguish initial readings from transitions.
- [x] Identify the front door contact and save its persistent ID privately.
- [x] Simulate door-open suppression and test the independent 30-second deadlines.
- [x] Store refresh tokens outside version control and keep them out of logs.
- [x] Complete live Ring login with two-factor authentication on the Pi.
- [x] Verify saved-token authentication twice in separate processes.
- [ ] Verify unattended renewal and recovery after a Pi reboot.
- [x] Exercise the standalone chime command adapter with a simulated transport.
- [x] Verify physical chime activation independently of the webhook receiver.
- [x] Connect the Ring adapter to the controller through the `Chime` interface.
- [ ] Test recovery after cloud or network failures.

### Deferred hardware checks

Use the [door monitor checklist](docs/testing.md#checking-the-door-monitor) with
tracing enabled. Keep real timestamps and device details in private test notes.

- [ ] Hold the door open for at least 65 seconds. Check for two refresh
      requests and corresponding contact readings. Confirm a crossing after
      30 seconds stays silent while the door is open.
- [ ] Close the door. Confirm polling stops and a crossing within 30 seconds
      logs door suppression. Check that suppression ends 30 seconds after close.
- [ ] Reopen during the countdown. Verify the original expiry is cancelled
      and the next close starts a full 30 seconds.
- [ ] Walk out normally. Compare the arrival order of door and camera events
      and confirm neither camera triggers an audible chime.
- [ ] After both timers expire, approach past both cameras within 30 seconds.
      Confirm two detections, one audible motion chime and UniFi push delivery.
- [ ] Start the receiver with the door already open. Verify suppression and
      polling begin from the first reading and stop polling on close.

### Connectivity hardware checks

Follow the [outage checklist](docs/testing.md#connectivity-outage-tests).
Record results separately for each case.

- [ ] Restore home Wi-Fi after a sustained outage while the Pi is running.
- [ ] Boot with Wi-Fi absent and restore it after startup. Verify the
      previous boot's journal is readable and the webhook address works.
- [ ] Interrupt only the bridge's Ring connection while Wi-Fi stays up.
      Change the door state while disconnected and verify resynchronization.
- [ ] Start the receiver while Ring is unreachable. Restore cloud access
      and verify automatic recovery without a second receiver restart.

### Automated regression tests

- [x] Replace the placeholder test script with Node's built-in test runner.
- [x] Test GET success and unmatched routes on an isolated loopback port.
- [x] Test valid and malformed JSON and bodies of 65,535, 65,536 and 65,537 bytes.

## 7. Deployment and monitoring

### Phase 3 — Unattended deployment

- [x] Choose Docker Compose and document the [deployment design](docs/docker.md).
- [x] Install Docker Engine and the Compose plugin on the Pi. Verify both
      while the existing receiver continues running in tmux.
- [x] Build a Node.js 24 ARM64 image with a minimal build context and an
      unprivileged runtime. Review installed dependencies and image contents.
- [x] Define the bridge in Compose. Validate its configuration and test with
      an isolated loopback port, synthetic events and no live credentials.
- [x] Exercise token replacement and container recreation with disposable
      files. Check permissions and graceful shutdown.
- [x] Before migration, record the native receiver's CPU and resident RAM
      plus Pi-wide CPU, available memory and swap for a baseline.
- [x] Prepare the tmux handover and rollback. Verify the port and Ring token
      directory have a single active owner at each step.
- [x] Move the live receiver from tmux to Compose with its persistent private
      directory. Confirm the webhook listener, initial sensor state and
      playback mode before starting monitoring work.

#### 3A — Ring session recovery

- [x] Implement and test [session retries](docs/ring.md#automatic-recovery)
      offline, including fresh readings, cleanup and shutdown.
- [ ] Deploy during an idle window and verify against live hardware.

#### 3B — Wi-Fi and network recovery

- [x] Set the home Wi-Fi profile to retry automatic connection indefinitely.
- [x] Enable [persistent system logging](docs/testing.md#system-journal)
      with a 100 MiB target and verify writes on disk.
- [ ] Evaluate Wi-Fi power saving and a connectivity watchdog. Distinguish
      Wi-Fi association, local routing, DNS and cloud outages before taking
      corrective action. Avoid repeated resets when an upstream service fails.

#### 3C — Stable webhook address

- [ ] Configure a DHCP reservation and verify the webhook address after reboot.

#### 3D — Startup and shutdown

- [ ] During a hardware test window, verify startup without login, recovery
      after a crash, clean shutdown and Ring token renewal after reboot.

#### 3E — Resource characterization

- [ ] After migration, compare the container and the whole Pi against the
      baseline over comparable idle and active periods. Include camera events
      and door polling. Record typical and peak CPU and RAM, sample interval,
      observation duration and whether CPU percentages refer to one core or all cores.
- [ ] Measure network traffic, disk reads and writes, image size and log
      growth separately. Check for memory growth over an extended run and
      summarize the capacity left for future projects. Keep raw logs private.

#### 3F — Hardware failure tests

Complete the [connectivity checks](#connectivity-hardware-checks) and
[door scenarios](#deferred-hardware-checks) in a coordinated test window.

### Phase 4 — Monitoring and dashboard

- [x] Remove sensitive request details before retaining event history.
      Configure bounded Docker logs for the lifetime of each container.

- [x] 4.1 Document the [Grafana plan](docs/monitoring.md), timer scenarios,
      measurement method and retention targets. Scope this work to Home Bridge.
- [ ] Record idle and active resource baselines before adding services.
      Repeat measurements after each addition.
- [x] 4.2 Run [Grafana](docs/grafana.md) in Compose. Verify
      database readiness, login protection and a synthetic TestData query.
- [x] Enable Tailscale Serve with automatic Grafana Viewer sign-in. Verify
      desktop and iPhone access, including cellular, and reject other identities.
- [x] Restart the remote containers, verify Viewer access and retire the
      Wi-Fi gateway. Confirm Grafana publishes no host port and direct
      connections to both former dashboard ports fail on the Pi.
- [x] Remove the retired Wi-Fi certificate profile on the iPhone. Verify
      the dashboard is unavailable on home Wi-Fi with Tailscale off and
      works after reconnecting.
- [x] 4.3 Add [Prometheus](docs/prometheus.md) on the monitoring network and
      verify self-scraping, persistent samples and Grafana connectivity.
- [x] 4.4 Collect Pi and application resource measurements with minimal access.
- [x] 4.5 Build a first system dashboard and practice PromQL queries.
- [x] 4.6 Expose typed, read-only bridge metrics including independent
      suppression gauges, playback outcomes and reading freshness.
- [ ] 4.7 Verify the overview layout on iPhone. Check [both live countdowns](docs/monitoring.md#walk-through-overlapping-timers),
      stale data handling and reconnects. Measure one-second refresh overhead.
- [ ] 4.8 Evaluate Alloy and Loki for collecting sanitized application events.
- [ ] 4.9 Build activity history and diagnostics. Verify webhook processing
      continues while monitoring is unavailable.
- [ ] 4.10 Test [retention](docs/monitoring.md#retention-targets), daily summaries
      and alert rules with disposable data before enabling them.

## 8. Fully local operation

- [ ] Investigate whether the Ring Chime supports local control.
- [ ] Evaluate alternative chimes if the current device requires cloud access.
- [ ] Implement a local adapter behind the same `Chime` interface.
- [ ] Verify camera-to-chime operation with internet access disconnected.
