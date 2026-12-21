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

### Save the private mapping

For an existing system, ask the operator to confirm the mapping on the Pi.
Leave the file there. Teammates reviewing the project can use the
[simulation](testing.md#simulate-a-visitor) without any account details.

For a new installation, the Ring account owner can run this one-time command
from `home-bridge/` after building and verifying the token. Stop the receiver
and monitor first. Use a private terminal and enter the exact, unique contact
name from the Ring app. The prompt echoes the name. The command looks up
the permanent ID in the same session and writes it without printing it.

```sh
node --input-type=module -e '
import { writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { withRingSession } from "./dist/integrations/ring/session.js";
import { withContacts } from "./dist/integrations/ring/discovery.js";

const prompt = createInterface({ input: process.stdin, output: process.stdout });
try {
    const name = (await prompt.question("Contact name in Ring: ")).trim();
    if (!name) throw new Error();
    await withRingSession((api, deadline) => withContacts(api, deadline, async (inventory, contacts) => {
        const matches = contacts.filter(contact => contact.name === name);
        if (inventory.incomplete || matches.length !== 1) throw new Error();
        const frontDoorSensor = matches[0].zid;
        if (typeof frontDoorSensor !== "string" || !frontDoorSensor.trim()) throw new Error();
        const path = join(homedir(), ".config", "home-bridge", "devices.json");
        await writeFile(path, JSON.stringify({ frontDoorSensor }), { flag: "wx", mode: 0o600 });
        console.log("Private door mapping created.");
    }));
} catch {
    console.error("Mapping failed. Check the name, hub, saved login and existing file.");
    process.exitCode = 1;
} finally {
    prompt.close();
}
'
```

The command requires a complete inventory and refuses to overwrite an existing
file. If it fails, check the private directory before retrying. Never commit
this file. Verify the selected contact by opening and closing the intended
door with playback disabled and following the [door checklist](testing.md#checking-the-door-monitor).

### Confirm startup

With a mapping, the receiver uses the saved Ring session. Stop other Ring
commands first and wait for `Front door monitor connected`. If the mapping is absent
or startup fails, HTTP remains available. Simulation still evaluates crossings.
Live mode skips playback until the monitor is ready and never falls back to
simulation. Correct the configuration and restart the receiver.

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


## Automatic recovery

The [receiver monitor](../src/integrations/ring/front-door.ts) keeps the
webhook listener running through Ring failures. A disconnected socket,
unavailable mapped hub, unknown contact or failed refresh disables the
live chime. Contact and connection listeners are removed before another
session begins. A new session discovers the contact again and applies its
initial reading before enabling playback. An open door continues to block
playback. The controller retains its open state and both timer deadlines
across session changes. Missed playback decisions are never queued.

The [retry loop](../src/integrations/ring/recovery.ts) waits 5, 10, 20,
40 and then 60 seconds between attempts. The delay starts after cleanup,
including pending token writes. Discovery has its own 30-second deadline.
A confirmed reading resets the delay. Shutdown cancels pending waits.
Missing configuration leaves the monitor disabled. Invalid mappings, local
credential failures and recognized authentication rejections require
operator attention. Check the mapping and saved token before restarting.

Grafana shows `Reconnecting` during backoff. The last known door value can
be stale. A silent connection can take up to about 150 seconds to detect
while closed, including the 30-second response window. These timings and
reconnection under real network loss require the [hardware tests](testing.md#connectivity-outage-tests).
