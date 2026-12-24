# Architecture and chime decisions

[Home Bridge documentation](../README.md#documentation)

The [system overview](../README.md#runtime-architecture) shows how the
components communicate. The controller applies these rules to each
[qualifying UniFi trigger](unifi.md#person-crossing-fields).

## Chime decisions

The controller logs each person crossing and checks the following conditions
in order. The first reason that blocks playback appears in the console.

```mermaid
flowchart TD
    Camera{Camera eligible?} -->|No| Suppress[Log suppression reason]
    Camera -->|Yes| Door{Door suppression active?}
    Door -->|Yes| Suppress
    Door -->|No| Cooldown{Chime cooldown active?}
    Cooldown -->|Yes| Suppress
    Cooldown -->|No| Ready{Simulation or live monitor ready?}
    Ready -->|No| Skip[Log unavailable device]
    Ready -->|Yes| Start[Start shared cooldown]
    Start -->|Default| Simulate[Log simulated ring]
    Start -->|Live| Play[Request motion sound]
```

The [door state machine](#door-state-machine) determines when the door blocks
playback. The [shared cooldown](#shared-chime-cooldown) applies across cameras.

## Shared chime cooldown

For POST events, the first eligible person crossing triggers the selected mode.
All cameras share one 30-second window measured from that decision. Later
crossings are logged without extending the window. At exactly 30 seconds
another crossing can ring. Restarting the process clears the cooldown.

Set `CHIME_COOLDOWN_MS` in [config.ts](../src/config.ts) and rebuild to change
the duration. By default all cameras qualify. To restrict them, set the
`CHIME_CAMERA_IDS` environment variable before startup to a comma-separated
list of private `sourceEvent.camera` values. An empty list disables ringing.
Keep identifiers out of version control.

Standalone Ring cloud playback has been verified. Fully local control remains unverified.

## Front door suppression

See [contact configuration](ring.md#front-door-suppression) for the sensor
mapping and [hardware checks](testing.md#checking-the-door-monitor) for the
expected console messages.

### Door state machine

```mermaid
stateDiagram-v2
    [*] --> Normal : Initially closed
    [*] --> DoorOpen : Initially open
    Normal --> DoorOpen : Open
    DoorOpen --> DoorOpen : Refresh still reports open
    DoorOpen --> ExitCooldown : Close reported or recovered
    ExitCooldown --> DoorOpen : Reopen before expiry
    ExitCooldown --> Normal : 30 seconds after close
```

Normal means the door permits playback. Camera eligibility and the shared
chime cooldown still apply. Set the refresh interval and the exit cooldown
independently in [config.ts](../src/config.ts), then rebuild and restart.

An open reading, including the startup snapshot, suppresses playback until
the door closes. A confirmed close starts `DOOR_CLOSE_SUPPRESSION_MS` (30 seconds).
Reopening cancels that countdown. An initial closed reading and duplicates
start no timers. The separate chime cooldown still starts on a playback decision.

While open, the bridge requests a fresh hub device list every 30 seconds
(`DOOR_REFRESH_INTERVAL_MS`). The Ring library feeds the results through
the same contact subscription as normal updates. A recovered close starts
the full exit window at receipt. After two minutes without a reading,
the monitor requests a hub list even if the last state was closed.
A missing reply after 30 seconds, an unknown reading or a failed refresh
disables live playback and starts [Ring recovery](ring.md#automatic-recovery).
The last known door state remains available for reconciliation. A refresh cannot recover a complete
open-close cycle missed between snapshots.
