# Home Bridge

Home Bridge receives UniFi Protect camera events on a Raspberry Pi.
The first goal is to sound a second-generation Ring Chime when a person
crosses a virtual line. **Playback defaults to simulation.**

## How it works

UniFi Protect Alarm Manager sends an HTTP request (a webhook) to the Pi when
a camera detects a crossing. The alarm can also send its usual push notification.
Use POST for chime decisions. GET only confirms that a crossing reached the Pi.

## Hardware and software

The target is a Raspberry Pi 5 with 64-bit Raspberry Pi OS, Node.js 24 and npm.
The live setup uses a UNVR Instant, UniFi Protect cameras, a second-generation
Ring Chime and a Ring Alarm contact sensor with its base station.
You can run the offline tests without these devices.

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

## Quick start

From the repository root in a fresh checkout, install the locked dependencies
and run the offline suite. The test command builds the TypeScript first.

```sh
cd home-bridge
npm ci
npm test
```

To receive webhooks, follow [installation and startup](docs/installation.md).
The receiver listens on port 8080 without authentication. Keep it on a trusted
network. Simulation can contact Ring when private device settings are present.

## Documentation

| Task | Guide |
| --- | --- |
| Understand chime decisions, cooldowns and the door state machine | [Architecture](docs/architecture.md) |
| Install, build or start the receiver and enable playback | [Installation](docs/installation.md) |
| Configure alarm webhooks and check person detection fields | [UniFi Protect](docs/unifi.md) |
| Authenticate, discover devices or configure the door contact | [Ring](docs/ring.md) |
| Run offline checks or diagnose hardware behaviour | [Testing](docs/testing.md) |
| Build and test the image or review the migration plan | [Docker](docs/docker.md) |
| Check outstanding work and deferred hardware tests | [Roadmap](ROADMAP.md) |

## Project structure

```text
home-bridge/
├── docs/                    # Guides by topic
├── src/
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

## Project status

The bridge supports simulated and live cloud playback. The receiver currently
runs in tmux. The image and Compose service support isolated testing. Live migration
and the monitoring dashboard are planned.
Fully local chime control remains unverified.
