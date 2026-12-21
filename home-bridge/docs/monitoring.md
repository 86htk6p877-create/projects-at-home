# Home Bridge monitoring plan

[Documentation index](../README.md#documentation) · [Implementation sequence](../ROADMAP.md#phase-4--monitoring-and-dashboard)

The bridge writes [rotating Docker logs](docker.md#view-receiver-logs).
Use the [Grafana setup](grafana.md) for a separate local instance with
synthetic data. [Prometheus](prometheus.md) now collects its own metrics.
The bridge panels, Pi-wide metrics and log collectors below are planned. Monitoring
has no role in deciding whether a chime should sound.

## What should I see on my phone?

Start with a read-only Grafana overview that answers one question at a glance.
If someone crosses a camera line now, can the bridge request a chime?

| Overview panel | Example during an exit |
| --- | --- |
| Playback | Live · suppressed |
| Front door | Closed 12 seconds ago |
| Door suppression | 18 s remaining |
| Shared chime cooldown | 6 s remaining |
| Last crossing | Suppressed because the door recently closed |
| Data freshness | Last successful sample 1 second ago |

Show a numeric countdown and a shrinking bar for **each** timer. Keep the
reason visible in text. An open door has no deadline. Show **Door open**
until the Pi receives a close. Display **Simulation** or **Unavailable**
when live playback cannot run. Camera eligibility is checked per crossing.

### Walk through overlapping timers

Use this synthetic sequence to test the dashboard against the
[controller rules](architecture.md#door-state-machine). Times are seconds
since the first playback decision. Values are shown immediately after each event.

| Time | Event | Door suppression | Chime cooldown | Effect |
| --- | --- | --- | --- | --- |
| 0 s | Eligible crossing with door closed | Inactive | 30 s | Request playback |
| 5 s | Door opens | Open | 25 s | Hold while open |
| 12 s | Door closes | 30 s | 18 s | Start door timer |
| 24 s | Another crossing | 18 s | 6 s | Suppress without extending either timer |
| 30 s | Chime cooldown expires | 12 s | Inactive | Still suppressed |
| 35 s | Door reopens | Open | Inactive | Cancel the old door deadline |
| 42 s | Old deadline passes | Open | Inactive | Stay suppressed |
| 50 s | Door closes | 30 s | Inactive | Start a new door timer |
| 80 s | Door timer expires | Inactive | Inactive | Allow an eligible crossing if live playback is available |

### How to make the countdown useful

The bridge owns both deadlines. Expose the remaining seconds as two gauges
(values that can rise or fall) derived from the controller's monotonic clock.
Clamp expired values to zero and expose door state separately. This avoids
reconstructing deadlines from logs or comparing clocks across machines.

Target one-second updates on the overview. Trial a one-second Prometheus
scrape of a small internal bridge endpoint and a one-second Grafana refresh.
A scrape is a scheduled read of current measurements. Grafana's
[minimum refresh interval](https://grafana.com/docs/grafana/latest/setup-grafana/configure-grafana/#min_refresh_interval)
defaults to five seconds. Test a lower minimum with only the overview set
to refresh that often. Check actual delay on an iPhone and measure the Pi's
CPU and disk writes before accepting the cadence. Keep host metrics slower.

Use the latest successful sample. Show **Data unavailable** on a failed
scrape, missing data or a sample older than three planned scrape intervals.
Check that the display recovers after the phone wakes or the bridge restarts.
A recent scrape proves the bridge answered. Show the last Ring reading and
monitor state separately. A quiet closed door can go a long time without
sending an update. Never infer a healthy Ring connection from HTTP alone.

## What runs where?

| Component | Responsibility | Learning exercise |
| --- | --- | --- |
| Home Bridge | Expose a read-only snapshot and counters on an internal listener separate from the camera webhook. | Compare a current value with a cumulative count. |
| Prometheus | Sample bridge and Pi metrics. | Use PromQL to graph RAM and count changes in suppression counters. |
| Grafana | Query data sources and display panels. | Build an overview, then save a reproducible dashboard definition in Git. |
| Grafana Alloy | Collect selected, sanitized bridge events when history is needed. | Verify the collector can restart without counting the same event twice. |
| Loki | Store and search the event stream. | Use LogQL to find the sequence that suppressed a crossing. |

Introduce one service at a time with Docker Compose. Keep collection
asynchronous so a slow query or failed collector cannot delay a webhook.
Keep data sources internal. Start with Grafana on loopback and synthetic
data. Require authenticated, encrypted access and a viewer account before
enabling phone access to live household data. Do not expose control actions,
the Docker socket, Ring files or raw webhook bodies to the dashboard.

For logs, evaluate a dedicated sanitized event stream to Alloy. The existing
Docker log files are managed by Docker. Leave them private and avoid direct
file parsing. Keep metric labels limited to known values such as suppression
reason and playback outcome. Exclude contact IDs, addresses and credentials.

## Activity and system views

- **Activity** shows crossings, door transitions, timer changes and playback
  outcomes in order. Distinguish a simulated decision, a skipped request,
  cloud acceptance and an error. Cloud acceptance cannot prove anyone heard
  the sound. Use counters for trends and events for individual occurrences
  that could fall between scrapes.
- **System** shows Pi and receiver CPU, RAM, temperature, storage, network
  traffic, uptime and restarts. Label process and host measurements separately.
  Mark unavailable measurements explicitly. Verify Pi memory accounting before
  relying on container totals. Record idle and active baselines before and
  after adding each service, including disk writes and free storage.

## Retention targets

| Data | Keep for | Implementation check |
| --- | --- | --- |
| Resource measurements | 7 days | Set the [Prometheus retention window](https://prometheus.io/docs/prometheus/latest/storage/) and measure actual disk growth. |
| Detailed activity | 30 days | Configure [Loki retention](https://grafana.com/docs/loki/latest/operations/storage/retention/) and verify the compactor removes expired events. |
| Daily totals | 12 months | Save daily summaries separately before raw data expires. Verify a summary remains readable after its source events expire. |

A seven-day Prometheus store also expires its recording rules' output.
Choose storage for daily totals after measuring current data volume. Use the
Pi's local calendar day, handle restarts and mark incomplete days. Docker's
size-based log rotation alone cannot guarantee 30 days of history.

## Acceptance checks

- Replay the timer table with synthetic data. Check zero, reopening,
  overlapping timers and both unavailable and simulation states.
- Disconnect each monitoring service and verify webhook responses and chime
  decisions still work. Check stale data, recovery and an iPhone reconnect.
- Verify a viewer cannot change the bridge or read credentials. Review
  exported dashboard definitions for household details before committing.
- Measure overhead and test expiry with disposable data before enabling
  longer retention. Decide on alerts after observing normal operation.
