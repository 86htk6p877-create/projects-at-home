# UniFi Protect webhooks

[Home Bridge documentation](../README.md#documentation)

## Alarm setup

In Protect Alarm Manager, keep the push notification action on the
line-crossing alarm. Add a webhook to the Pi on port 8080 using the
paths below. Choose POST with the alarm JSON for person detection.
GET is a diagnostic because it carries no camera ID or object type.
Use only a trusted network. The receiver accepts unauthenticated requests.

## Webhook processing

The [HTTP server](../src/http/server.ts) passes requests to the
[UniFi handler](../src/integrations/unifi.ts). These are the two supported routes.

```mermaid
flowchart TD
    Request[Webhook] -->|GET /unifi/line-crossing| Diagnostic[Log crossing only]
    Request -->|POST /unifi/events| Parse[Read JSON]
    Parse -->|Each trigger| Match{Person crossing with camera ID?}
    Match -->|No| Ignore[Skip this trigger]
    Match -->|Yes| Notify[Send camera ID to controller]
```

The [JSON reader](../src/http/request.ts) limits POST bodies to 64 KiB.
HTTP 200 means the bridge processed the request. A request can contain
zero qualifying triggers or several.

## Person crossing fields

Each entry in `alarm.triggers` must satisfy all four conditions to reach the
[controller](architecture.md#chime-decisions).

| Field relative to a trigger | Required value |
| --- | --- |
| `key` | `line_crossed` |
| `sourceEvent.type` | `smartDetectLine` |
| `sourceEvent.camera` | Nonblank camera identifier |
| `sourceEvent.smartDetectTypes` | Array containing `person` |

The handler skips incomplete triggers and continues through the array.
See [receiver tests and HTTP responses](testing.md#test-the-receiver).
