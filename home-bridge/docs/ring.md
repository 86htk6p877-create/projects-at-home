# Ring devices and credentials

[Home Bridge documentation](../README.md#documentation)

Stop the receiver before using these standalone commands. Only one process
should own the Ring session. Keep account and sensor details private.

## Ring credential checkpoint

Run the [authentication CLI](../src/cli/ring-auth.ts) from the Home Bridge directory on the Pi.
Use a private terminal and the same Linux user for both commands. Neither
command starts the receiver or activates devices. Run one exchange at a time
to avoid competing token rotations.

```sh
npm run build
npm run ring:login
npm run ring:verify
```

Login prompts for the Ring email, password and, if requested, a verification
code. Input stays hidden. A successful login replaces the stored refresh token.
Verification runs in a fresh process and contacts Ring using the saved token.
Each successful command saves the latest token. Run verification again to
confirm the replacement works without another interactive sign-in.

The token is plain text in `~/.config/home-bridge/ring-refresh-token`.
The directory and file use owner-only permissions. Keep the file private,
including any temporary files left after an interruption. Never paste a token
into a command, issue or log. If verification fails, check connectivity and
file permissions before repeating login. These commands exit after one
exchange. Stop a receiver using the door monitor before running any Ring CLI
command to avoid competing token updates.

### Token storage and recovery

The [credential store](../src/integrations/ring/credentials.ts) writes a private
temporary file, syncs it to storage, renames it over the previous token and
syncs the directory. A reader that detects a detached file reopens the path.

Use local storage on one Pi. On each load or save the store checks the writer
process ID in recognized temporary filenames. It removes files left by exited
writers and preserves files with active or unknown writers, including older
filenames without a process ID.

If the Pi stops after Ring rotates the token but before the replacement reaches
disk, the saved token may be invalid. Try verification first. If Ring rejects
the saved token, repeat the interactive login. Keep credentials and real
webhook payloads out of logs, fixtures and reviews.

## Ring device discovery

After verification, run `npm run ring:devices` from this directory. Run only
one Ring command at a time because each command can rotate the stored token.

The [discovery adapter](../src/integrations/ring/discovery.ts) queries Ring for
chime models, Alarm base station counts and reported contact states. It sends
no chime or alarm commands. Output omits device names and identifiers. Keep
the snapshot private because contact states can reveal household activity.

Contact numbers apply only to the current run. A missing reading appears as
`unknown`. If a hub fails to respond, the command flags an incomplete
inventory and exits with a nonzero status. The discovery deadline is 30 seconds.

## Monitor contact sensors

After the credential checkpoint, run `npm run ring:monitor` from this directory.
This is a live Ring session. Keep the output private and avoid running other
Ring commands until the monitor exits. The monitor sends no chime or alarm
commands. It requires a complete Alarm inventory with at least one contact.

The [monitor](../src/integrations/ring/monitor.ts) labels each starting state
as `Initial`, then prints `Change` only when the state changes. A missing
reading is `UNKNOWN`. Timestamps are UTC receipt times on the Pi. They cannot
establish the delay from physical movement without a separate time reference.

To identify a contact, use a disarmed system and operate one door at a time.
Watch for the same contact number to report `OPEN` and then `CLOSED`.
Numbers apply to this run only. Press Ctrl+C to unsubscribe, disconnect
and finish saving any rotated credentials. The 30-second discovery deadline
applies to startup only. The standalone monitor never starts suppression.

## Front door suppression

At startup the [door monitor](../src/integrations/ring/front-door.ts) reads
`~/.config/home-bridge/devices.json`. Its `frontDoorSensor` field must contain
the permanent Ring contact ID as a string. Keep this file private. A numbered
contact label from discovery is temporary and cannot identify the door reliably.

With a mapping, the receiver uses the saved Ring session. Stop other Ring
commands first and wait for `Front door monitor connected`. Without a mapping,
or if the initial connection fails, HTTP continues with camera filtering and
cooldown in simulation mode only. Restart the receiver after correcting the configuration.

See the [door state machine](architecture.md#door-state-machine) for
suppression and polling, and the [door checklist](testing.md#checking-the-door-monitor)
for live verification.

## Physical chime check

**This command can sound the physical chime.** After building and verifying
credentials, run `npm run ring:chime` when someone is ready to listen.
Run one Ring command at a time. The diagnostic bypasses the webhook receiver
and its cooldown. It requires exactly one chime on the account, a Chime v2.

The [adapter](../src/integrations/ring/chime.ts) plays the configured motion
sound without changing device settings. The command accepts no
arguments. Confirm playback by ear. A successful API
response alone cannot verify the sound. The Ring client may retry network
requests. After a timeout, check for delayed playback before trying again.
