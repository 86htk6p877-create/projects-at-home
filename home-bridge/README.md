# Home Bridge

A visitor walks up the front path. A security camera spots them and a chime
sounds inside the house, even if the visitor never presses the doorbell.

**UniFi Protect** is the camera system. It reports when a person crosses a
virtual line drawn on the camera view. **Ring Chime** is a plug-in speaker
that plays a notification sound indoors. Home Bridge runs on a Raspberry Pi
and decides which camera events should make the speaker sound.

## Why a bridge?

In this setup, UniFi Protect can tell the Pi that someone crossed a line,
but it cannot tell the Ring Chime to play a sound directly. The two systems
use separate interfaces. Home Bridge receives the camera event from UniFi
Protect, decides whether to ring, and sends the command through Ring’s
cloud API.

Two cameras can see the same visitor a few seconds apart. The first eligible
crossing rings the chime and starts a 30-second cooldown shared by all cameras.
A second crossing during that window stays quiet.

Someone leaving the house crosses the same lines. When the Pi learns that
the front door is open, it suppresses the chime until 30 seconds after the
door closes. Reopening cancels that countdown. UniFi push notifications
remain independent of the chime.

## Current status

**Playback defaults to simulation.** The live deployment runs in Docker
Compose and uses Ring's cloud for contact updates and playback. The webhook
accepts unauthenticated requests, so keep it on a trusted network. Fully
local operation remains [future work](ROADMAP.md).

## How it works

When a camera detects a crossing, UniFi Protect sends a message to the Pi
over the network. This automatic HTTP request is called a webhook. A POST
request includes the camera and detection details the bridge needs to decide
whether to ring. A GET request only confirms that a message reached the Pi.

## Runtime architecture

Two inputs drive the [controller](src/core/controller.ts). A camera crossing
requests a decision. A contact reading updates the door state for that decision.

```mermaid
flowchart TD
    Protect[UniFi Protect] -->|HTTP| Receiver
    Cloud[Ring cloud] <-->|Contact updates and refreshes| Monitor
    subgraph Pi[Raspberry Pi]
        Receiver[Webhook receiver] -->|Person crossing| Controller
        Monitor[Door monitor] -->|Door state| Controller
        Controller -->|Live playback| Adapter[Chime adapter]
    end
    Adapter -->|Motion sound request| Cloud
    Cloud --> Chime[Ring Chime]
```

[Startup](src/index.ts) connects the receiver and door monitor. In live mode
the monitor and chime adapter share one Ring session. Simulation logs the
decision locally.

## Try it without hardware

On Linux with Node.js 24 and npm, start in the repository root of a fresh
checkout. Installation downloads locked dependencies. The tests build
TypeScript and run offline.

```sh
cd home-bridge
npm ci
npm test
```

Next, [simulate a visitor passing two cameras](docs/testing.md#simulate-a-visitor).
Expect one simulated ring followed by one suppressed crossing. The example
uses a temporary local port and needs no camera, Ring account or Docker.

## Live setup

The target is a Raspberry Pi 5 with 64-bit Raspberry Pi OS, Node.js 24 and npm.
The live setup uses a UNVR Instant video recorder, UniFi Protect cameras, a second-generation
Ring Chime and a Ring Alarm contact sensor with its base station. The sensor
reports whether the front door is open or closed.

Start with [installation](docs/installation.md), then follow the
[Ring setup](docs/ring.md) and [UniFi webhook guide](docs/unifi.md).
Even in simulation, a configured contact can open a live Ring session.
For an existing deployment, see [Compose operations](docs/docker.md#operate-the-receiver).

## Documentation

| Task | Guide |
| --- | --- |
| Understand chime decisions, cooldowns and the door state machine | [Architecture](docs/architecture.md) |
| Install, build or start the receiver and enable playback | [Installation](docs/installation.md) |
| Configure alarm webhooks and check person detection fields | [UniFi Protect](docs/unifi.md) |
| Authenticate, discover devices or configure the door contact | [Ring](docs/ring.md) |
| Run offline checks or diagnose hardware behaviour | [Testing](docs/testing.md) |
| Build, update or roll back the receiver | [Docker](docs/docker.md) |
| Start Grafana and explore synthetic data | [Grafana setup](docs/grafana.md) |
| Query real CPU and memory measurements from the collector | [Prometheus](docs/prometheus.md) |
| Check the door, live timers, activity and Pi resources | [Grafana dashboards](docs/monitoring.md) |
| Check outstanding work and deferred hardware tests | [Roadmap](ROADMAP.md) |

## Project structure

```text
home-bridge/
├── docs/                    # Guides by topic
├── monitoring/              # Prometheus configuration and Grafana dashboards
├── src/
│   ├── metrics.ts             # Private read-only measurements
│   ├── cli/
│   │   ├── ring-chime.ts     # Request audible playback
│   │   ├── ring-monitor.ts   # Observe contact transitions
│   │   ├── ring-devices.ts   # Print a one-time device snapshot
│   │   └── ring-auth.ts      # Interactive login and saved-token check
│   ├── index.ts              # Connect the modules and start the server
│   ├── config.ts             # Network, camera and cooldown settings
│   ├── core/
│   │   └── controller.ts     # Decide whether to ring or suppress
│   ├── http/
│   │   ├── server.ts         # HTTP responses and error handling
│   │   └── request.ts        # Limit request size and parse JSON
│   ├── integrations/
│   │   ├── ring/
│   │   │   ├── chime.ts      # Select the target and request playback
│   │   │   ├── credentials.ts # Private refresh token storage
│   │   │   ├── front-door.ts # Track and refresh the mapped contact
│   │   │   ├── session.ts    # Manage authenticated Ring sessions
│   │   │   ├── monitor.ts     # Filter repeated contact readings
│   │   │   └── discovery.ts   # Read chimes, base stations and contacts
│   │   └── unifi.ts          # Match webhook routes and identify crossings
│   └── utils/
│       └── logger.ts         # Add local timestamps to log messages
├── tests/                   # Offline checks and simulated Ring responses
├── compose.grafana.yaml     # Independent local dashboard service
├── compose.yaml             # Service, ports and persistent storage
├── Dockerfile               # Build and runtime image stages
├── .dockerignore            # Limit build inputs
├── AGENTS.md                 # Project engineering instructions
├── README.md                 # Overview and documentation index
├── ROADMAP.md                # Development and verification plan
├── package.json              # Dependencies and npm scripts
├── package-lock.json         # Resolved dependency versions
└── tsconfig.json             # TypeScript compiler settings
```
