# Docker image and Compose

[Home Bridge documentation](../README.md#documentation)

The [Dockerfile](../Dockerfile) builds a local image. The live receiver
runs in Compose. Reboot testing remains on the
[roadmap](../ROADMAP.md#phase-3--unattended-deployment).

## Build and test the image

From `home-bridge/` on the ARM64 Pi with Docker Engine and Buildx installed,
run the following commands. Review the script before running it with sudo.

```sh
sudo docker build -t home-bridge:dev .
sudo bash tests/docker-smoke.sh
```

The build uses the current directory as input. The [.dockerignore](../.dockerignore)
allowlist passes the locked package manifests, TypeScript configuration and
source files. The first build needs network access for the base image and npm
packages. The tag `home-bridge:dev` names the local result.

The build stage installs locked dependencies, compiles TypeScript and removes
development packages. Dependency install scripts are disabled, including the
FFmpeg download. Revisit that decision before adding video features. To update
Node.js, review a new official Node 24 Debian image digest, replace the pinned
digest in the Dockerfile and rebuild. Repeat the [offline tests](testing.md)
and the container check before deploying an update.

The [smoke test](../tests/docker-smoke.sh) runs the receiver as a non-root
user with a read-only filesystem, no mounts and only container loopback.
It checks the diagnostic GET and sends two synthetic triggers in one POST.
Expect one simulated ring, one cooldown suppression and a clean shutdown.
The script removes its temporary container. It never publishes port 8080.
If it fails, check the image tag and Docker access first. This test does
not verify Ring connectivity, token rotation or physical playback.

## Test Compose without hardware

The [Compose file](../compose.yaml) defines one service called `bridge`.
After building `home-bridge:dev`, use Python 3 from the normal Pi account
inside `home-bridge/`. Review the [test](../tests/compose-smoke.py) and
Compose file first. Docker commands require administrator privileges.

```sh
sudo -v
python3 tests/compose-smoke.py
```

The first command validates sudo access in the current terminal. The test
uses that authorization only for Docker commands. It creates a unique Compose
project, uses an empty temporary directory and publishes an automatically
assigned port on loopback. No live configuration is needed.

Expect a PASS line after HTTP GET and POST, camera filtering configuration,
private file permissions, simulated token replacement and clean shutdown.
A replacement container must read the latest synthetic token. The test
removes the project and temporary files. If startup fails, check sudo
authorization and the local image tag. This check requires no camera events.

## Service configuration

Keep settings in a private file outside the checkout. Use
`sudo docker compose --env-file "$settings" config --quiet` to validate the
configuration after assigning the absolute file path to the shell variable
`settings`. This command does not start the receiver.

| Setting | Meaning |
| --- | --- |
| `BRIDGE_UID`, `BRIDGE_GID` | Required numeric owner IDs. Run `id -u` and `id -g` as the non-root account owning the private directory. |
| `BRIDGE_CONFIG_DIR` | Required absolute path to an existing private directory. Compose refuses to create a missing path. |
| `BRIDGE_TZ` | Time zone for application timestamps. Defaults to UTC. Use the Pi’s time zone for local event correlation. |
| `BRIDGE_TAG` | Local image tag, default `dev`. Use a versioned tag for deployment. |
| `BRIDGE_BIND_IP`, `BRIDGE_PORT` | Default to loopback and a Docker-assigned port. Set the trusted interface address and port 8080 only at handover. |
| `LIVE_CHIME`, `TRACE_FRONT_DOOR` | Both default to 0. Set either to 1 to enable its feature. |
| `CHIME_CAMERA_IDS` | Optional [camera filter](architecture.md#shared-chime-cooldown). Omit to allow all cameras. An empty value blocks all. |

Keep the Ring token in the private directory. Never put it in the settings
file. The service drops Linux capabilities and runs with a read-only root
filesystem. Its writable configuration mount allows token rotation.

## View receiver logs

For the default project and service names, run this from any directory.

```sh
sudo docker logs --tail 100 --follow home-bridge-bridge-1
```

This shows the last 100 lines and streams new events. Ctrl+C stops the viewer
and leaves the bridge running. Use `--since 30m` to select the last half hour.

The [local logging driver](https://docs.docker.com/engine/logging/drivers/local/)
rotates at 5 MiB and keeps up to three files. History survives a restart of
the same container. Removing or replacing it discards its history. Request
logs omit addresses, URLs, headers and bodies. Door and camera timestamps
still reveal household activity. Keep the output private.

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

### Token persistence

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

### Startup, recovery and rollback

1. Build a versioned image. Test in simulation with a separate loopback port
   and an empty temporary home. Leave the real configuration unmounted.
   Simulation alone can still contact Ring when a sensor mapping exists.
2. Verify token replacement survives container recreation with a disposable
   directory. Keep the webhook on a trusted network and verify the
   configured log limits before migration.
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
