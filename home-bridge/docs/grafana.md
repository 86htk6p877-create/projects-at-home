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

## Bundled data sources

Grafana starts a separate process for each bundled backend it loads.
The [Compose configuration](../compose.grafana.yaml) sets
`GF_PLUGINS_DISABLE_PLUGINS` to skip 13 unused backends. Prometheus supplies
live measurements. Loki remains available for planned event history.
The built-in TestData source still works. Disabling plugin preinstallation
alone leaves the bundled backends running.

To use one of the excluded sources, remove its exact ID from the
comma-separated list and run `bash scripts/start-grafana.sh` from
`home-bridge/`. The script recreates Grafana with its existing database.
Remove the entire exclusion setting and rerun the script to restore all
bundled plugins. After an upgrade, check the list against the new image.

With the Bash array above, run `"${grafana[@]}" top grafana` to inspect
the processes. Expect Grafana and two plugin processes. Verify the desktop
and phone views, a live Prometheus panel and the TestData practice query.

### Pi 5 comparison with Grafana 13.4.0

The client replayed the nine Overview panel requests every second for
one 30-second trial before the change and two 30-second trials after it.
All 810 requests succeeded. The workload excludes browser rendering and
Tailscale transport. The CPU numbers include the local test client.

| Measurement | Before | After |
| --- | ---: | ---: |
| Grafana processes including plugins | 16 | 3 |
| Grafana proportional memory after the trials | 765 MiB | 409 MiB |
| Mean available Pi memory during the trials | 6,381 MiB | 6,452 MiB |
| Mean whole-Pi CPU | 4.75% | 4.61% |
| Median time for one refresh | 41.1 ms | 39.5 ms |

Proportional memory divides shared pages among processes. Linux can already
reclaim many file-backed pages. The 356 MiB reduction in Grafana's footprint
therefore differs from the observed 71 MiB increase in available host memory.
These short trials support keeping one-second refresh. CPU and timing
differences are too small to establish a speed improvement.
