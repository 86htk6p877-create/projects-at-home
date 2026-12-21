# Prometheus monitoring

[Documentation index](../README.md#documentation) · [Grafana setup](grafana.md)

Prometheus collects measurements and saves them with timestamps. Grafana
queries those stored samples. The examples below measure Prometheus itself.
The [live dashboards](monitoring.md) also query the bridge once per second.
Prometheus joins the existing `home-bridge_default` receiver network.
Grafana stays on the monitoring network. Both networks can reach the
Prometheus API, so keep untrusted containers off them.

Start the [Docker receiver](docker.md) before starting Prometheus.
For live metrics, set `BRIDGE_METRICS=1` in the private receiver environment
file and deploy a metrics-capable image during an idle window. This enables
`GET /metrics` on container port 9464. Leave that port unpublished.
The camera webhook stays on its existing port. Stop monitoring before
removing the receiver network. Verify `up{job="bridge"}` returns 1 in Explore.

## Start the collector

Complete [Grafana setup](grafana.md) first. Save any open dashboard edits.
From `home-bridge/` as the same Pi account, run the following command.

```sh
bash scripts/start-prometheus.sh
```

The [script](../scripts/start-prometheus.sh) checks the configuration with
`promtool`, starts the collector and waits for a successful scrape. It then
runs the Grafana startup script to load the [data source](../monitoring/grafana-prometheus.yaml).
The initial deployment can recreate Grafana. Its database stays in the existing
private directory. Expect `Prometheus self-scrape succeeded` and
`database ok`. The live bridge runs in its own Compose project.

The [scrape configuration](../monitoring/prometheus.yml) samples the collector's
own metrics every five seconds. Inside the collector, `localhost:9090` points
back to itself. Inside Grafana, `localhost` means Grafana, so Grafana uses
`http://prometheus:9090` on the shared Compose network. Docker publishes no
Prometheus port on the host. Open Grafana through the private
[Tailscale gateway](grafana.md#connect-through-tailscale). TestData remains available for practice.

## Explore real measurements

Open **Explore** in Grafana, select **Prometheus**, choose **Code** and use
**Last 5 minutes** with a five-second refresh. Run one PromQL expression at
a time. PromQL is Prometheus's query language.

| Expression | Meaning |
| --- | --- |
| `up{job="prometheus"}` | 1 for a successful scrape, 0 for a failed scrape. A gap can mean collection stopped. |
| `process_resident_memory_bytes{job="prometheus"} / 1024 / 1024` | Current resident memory in MiB. This gauge can rise and fall. |
| `rate(process_cpu_seconds_total{job="prometheus"}[1m]) * 100` | Average CPU usage over the preceding minute as a percentage of one core. |

The CPU counter accumulates processor time. The rate estimates seconds of CPU
used per second of elapsed time. One fully occupied core corresponds to 100%.
A multithreaded process can exceed 100%. Allow a minute for a full window.
The graph refresh and scrape interval are independent. Repeating a query over
the same fixed time range and step should preserve the historical samples.

## Storage and troubleshooting

The [Compose project](../compose.grafana.yaml) stores the time-series database
in the named volume `prometheus-data` with a seven-day retention target.
Keep the volume when replacing the container. Removing it deletes history.
An ordinary restart preserves the data.

Use the following checks from `home-bridge/` if Grafana reports no data.

```sh
monitor=(sudo docker compose --env-file "$HOME/.config/home-bridge-grafana/compose.env" -f compose.grafana.yaml)
"${monitor[@]}" ps
"${monitor[@]}" exec -T prometheus /bin/promtool query instant http://localhost:9090 'up{job="prometheus"}'
```

If the query returns 1, check the selected Grafana data source and time range.
Otherwise review the collector's recent logs privately with
`"${monitor[@]}" logs --tail 30 prometheus`. A successful self-scrape says
nothing about the camera receiver or Ring connection.

See [Prometheus getting started](https://prometheus.io/docs/prometheus/latest/getting_started/)
and [Grafana data source provisioning](https://grafana.com/docs/grafana/latest/administration/provisioning/)
for the underlying configuration.
