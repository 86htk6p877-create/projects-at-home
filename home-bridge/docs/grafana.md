# Grafana on the Pi

[Documentation index](../README.md#documentation) · [Monitoring plan](monitoring.md)

Grafana is the dashboard application. This first exercise uses generated
measurements so you can explore charts before connecting a real data source.
It does not install Prometheus or connect to the live bridge.

## Start Grafana

Use the normal Pi account with Docker Engine, the Compose plugin, Bash,
Python 3 and sudo access. From `home-bridge/`, review the
[start script](../scripts/start-grafana.sh) and [Compose file](../compose.grafana.yaml).
Run the script without prefixing it with sudo.

```sh
bash scripts/start-grafana.sh
```

The script creates private files under `~/.config/home-bridge-grafana/`
and uses sudo only for Docker. It starts an independent Compose project
called `home-bridge-monitoring`. The first run downloads a pinned
[Grafana Open Source image](https://grafana.com/docs/grafana/latest/setup-grafana/installation/docker/).
The bridge keeps its existing network and port.

Expect the version and `database ok` after startup. The data directory
persists across container replacement. Keep the directory and its backups
private. Grafana has no mount for the Ring configuration or Docker socket.

## Connect through Tailscale

Grafana publishes no host port. The startup script checks database health
inside the container. The Pi uses a separately managed Tailscale Serve
gateway on the monitoring network. Its configuration, credentials and
device addresses remain outside Git. Starting Grafana alone does not
configure remote access.

Connect to Tailscale with the authorized account even on home Wi-Fi.
Open the private HTTPS address for desktop or append `/m` for mobile.
The gateway maps the approved identity to a Viewer and rejects other
identities. Keep Funnel disabled. The Viewer cannot administer Grafana
or configure data sources.

## First exercise (requires separate administrator access for setup)

If no practice source exists, add the built-in [TestData data source](https://grafana.com/docs/grafana/latest/datasources/testdata/)
from **Connections** and name it `Practice - TestData`. Open **Explore**,
select that source and run a random
walk query. The generated line illustrates how a measurement changes over
time. Change the time range and refresh the query. The values are synthetic
and tell you nothing about actual CPU usage or door events.

Once familiar with generated data, [start Prometheus](prometheus.md)
to compare it with stored measurements. The Grafana-only startup command
provisions the connection, which requires a running collector to return data.

## Inspect or stop only Grafana

Run these commands from `home-bridge/` in Bash. The array keeps all commands
pointed at the same project and private settings file.

```sh
grafana=(sudo docker compose --env-file "$HOME/.config/home-bridge-grafana/compose.env" -f compose.grafana.yaml)
"${grafana[@]}" ps
"${grafana[@]}" logs --tail 30 grafana
```

If startup fails, check container health, Docker access and directory ownership.
Keep logs private. To pause Grafana run `"${grafana[@]}" stop grafana`.
Run the start script again to resume. The restart policy is `unless-stopped`.
To upgrade, review the release, back up data while stopped and update
the tag and digest together after confirming ARM64 support.
