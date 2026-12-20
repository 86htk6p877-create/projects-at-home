# Device integrations

## UniFi Protect

The [HTTP server](../http/server.ts) passes each request to the
[UniFi handler](unifi.ts). GET line crossings are diagnostic. For a POST,
the handler checks each trigger for a person crossing and forwards its
camera ID to the [controller](../core/controller.ts). The controller owns
camera eligibility and the shared cooldown. A successful HTTP response
only confirms that the route accepted the request.

## Ring

The [authentication CLI](../cli/ring-auth.ts) runs independently of the
receiver. Login exchanges interactive credentials for a refresh token.
Verification loads that token in a fresh process and exchanges it with Ring.
Both commands save the returned token before reporting success. Run only
one exchange at a time to avoid competing token rotations.

The [credential store](ring/credentials.ts) writes a private temporary file,
syncs it, renames it over the previous token and syncs the directory.
A reader that finds its file detached retries with the current path.
On the next load or save, cleanup checks the process ID in each recognized
temporary filename. It preserves files with an active or unknown writer,
including older filenames without a process ID. Use local storage on one Pi.

A crash before replacement can leave the old token on disk even if Ring has
already rotated it. If verification fails, follow the
[credential checkpoint](../../README.md#ring-credential-checkpoint).
Keep tokens and real webhook payloads out of logs, fixtures and reviews.
