# Docker Compose deployment plan

[Home Bridge documentation](../README.md#documentation)

**Design only.** The Pi currently runs the receiver in tmux. The existing
[build and run instructions](installation.md#build-and-run) still apply. Track implementation
in the [deployment roadmap](../ROADMAP.md#phase-3--unattended-deployment).

## Service boundaries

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

## Token persistence

A [bind mount](https://docs.docker.com/engine/storage/bind-mounts/) makes a
host directory visible inside a container. Map the Pi's private
`~/.config/home-bridge/` directory to the corresponding path under the
container user's home. Match the host owner's numeric user and group IDs
and set the container home explicitly. Verify directory mode `0700` and
token mode `0600` with disposable files first.

The [token store](../src/integrations/ring/credentials.ts) writes a temporary
file and renames it over the old token. This requires a writable directory.
Mounting just the token file would obstruct replacement. Stop the receiver
before using any standalone Ring command against the same directory.

## Startup, recovery and rollback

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
work](../ROADMAP.md#phase-4--monitoring-and-dashboard). Redact private request
details and set retention limits before enabling persistent event logs.
