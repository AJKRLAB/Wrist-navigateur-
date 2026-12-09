# Communication Protocol v1

Status: **frozen draft for the Phase 1 bridge spike.** The JSON Schema is
`shared/protocol/schema/v1.json`; the reference helpers and tests are in
`shared/protocol/js/protocol.mjs` and `shared/protocol/test/protocol.test.mjs`.

## 1. Roles and transport

```
Android app (Kotlin)                 Zepp app on the same phone              Watch (JS)
┌─────────────────────┐   HTTP    ┌──────────────────────────┐   BLE/ZML  ┌──────────────┐
│ NavigationService   │◄─────────►│ Side Service (JS)        │◄──────────►│ Mini Program │
│ Local HTTP server   │ 127.0.0.1 │ fetch() + ZML messaging  │            │ pages        │
└─────────────────────┘           └──────────────────────────┘            └──────────────┘
```

- The **Android app is the server**. It binds to `127.0.0.1` only; it never
  listens on a LAN/WAN interface.
- The **side service is the client**. It polls the local server and relays
  messages to the watch with ZML.
- The **watch initiates the ZML handshake** by sending `hello` / its first
  request. Messages sent by the side service before the handshake are lost;
  the side service must not assume it can push at any time.
- The watch never calculates routes. It receives geometry and steps from the
  phone and renders them.

The loopback HTTP path is **UNVERIFIED on real hardware**. If the Zepp app
blocks `http://127.0.0.1`, the same protocol runs over a configurable HTTPS
relay; the BLE GATT fallback is a separate transport spike.

## 2. HTTP endpoints

All responses are UTF-8 JSON with `Cache-Control: no-store`.

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/v1/ping` | Liveness + protocol version. No state change. |
| `GET` | `/v1/state?since=<seq>` | Messages newer than `since` (navigation state deltas). |
| `GET` | `/v1/route/{routeId}` | Full route JSON, fetched once when navigation starts. |

`/v1/ping`:

```json
{ "ok": true, "version": 1, "service": "wrist-navigator-android", "time": 1765300000000 }
```

`/v1/state?since=3`:

```json
{
  "seq": 4,
  "messages": [
    {
      "v": 1,
      "type": "nav_state",
      "id": "state_4_1765300000123",
      "ts": 1765300000123,
      "seq": 4,
      "payload": { "state": "navigating", "seq": 4, "remainingDistance": 820 }
    }
  ]
}
```

`GET /v1/route/{routeId}` returns `{ "ok": true, "route": { ... } }` or a
structured `404`. Route transfers over BLE use the chunked messages below.

## 3. Envelope

Every message:

```json
{
  "v": 1,
  "type": "nav_state",
  "id": "m_lx3k_1_9f2a1c",
  "ts": 1765300000123,
  "seq": 12,
  "replyTo": "m_lx3k_0_7ab3d1",
  "payload": {}
}
```

| Field | Required | Meaning |
|---|---|---|
| `v` | yes | Protocol version, currently `1` |
| `type` | yes | One of the types below |
| `id` | yes | Unique message id, 8–64 chars, used for dedupe/replies |
| `ts` | yes | Sender's Unix epoch milliseconds |
| `seq` | yes for state streams | Monotonic per sender; used for ordering and cursors |
| `replyTo` | no | `id` of the request being answered |
| `payload` | yes | Type-specific object |

Message types: `hello`, `hello_ack`, `watch_ready`, `heartbeat`, `ack`,
`route_push`, `route_chunk`, `route_commit`, `location`, `nav_state`,
`off_route`, `reroute_request`, `reroute_result`, `error`.

Navigation states: `idle`, `waiting_for_phone`, `connecting`,
`route_received`, `ready`, `navigating`, `recalculating`, `off_route`,
`gps_unavailable`, `connection_lost`, `arrived`, `stopped`, `error`.

## 4. Route transfer

Routes contain latitude/longitude pairs in **WGS-84 degrees**, as
`[lat, lon]` (GeoJSON order is lon/lat; do not mix them). A route has at least
two geometry points and at least one step. Steps reference the geometry by
`geometryIndex`.

For BLE, a route is serialized to UTF-8 JSON, sliced into chunks, base64
encoded, and sent as `route_chunk` messages:

```json
{
  "v": 1, "type": "route_chunk", "id": "m_...", "ts": 1765300000123, "seq": 0,
  "payload": {
    "transferId": "t_lx3k_1",
    "routeId": "route_lx3k",
    "index": 0,
    "total": 3,
    "data": "eyJyb3V0ZUlkIjoi..."
  }
}
```

Rules:

1. The receiver validates `index < total`, the same `transferId` and `routeId`
   for every chunk, and reassembles in index order.
2. Missing, duplicate-with-different-bytes, or out-of-range chunks reject the
   whole transfer; the sender retries from chunk 0.
3. `route_commit` carries the validated full route and is the only message that
   makes a route available to navigation.
4. A new `transferId` supersedes an older incomplete transfer for the same
   `routeId`.
5. The default chunk budget is 1 800 UTF-8 **bytes** before base64 (never split
   by string index, which would corrupt multi-byte characters); the real BLE
   limit is **UNVERIFIED** and must be measured (P1-06).

## 5. Ordering, dedupe, freshness

- `seq` is strictly increasing per sender for state streams. The receiver drops
  a message whose `seq` is not newer than the last applied one.
- `id` is remembered for a bounded window (e.g. last 64 messages) to drop
  duplicates after a reconnect.
- A location is shown as **live** only if `now - ts <= 5 s` and
  `accuracy <= 50 m`. Older or less accurate fixes may be shown as "last known"
  with a timestamp, never as the current position.
- Clock skew is tolerated: if `ts` is more than 1 s in the future, treat the
  fix as stale.
- Heartbeat interval: 10 s while navigating, 30 s while idle. Three missed
  heartbeats → `connection_lost`; the watch keeps the last valid route and says
  it is stale.

## 6. Error handling

Errors use the `error` type and a stable code:

```json
{
  "v": 1, "type": "error", "id": "m_...", "ts": 1765300000123,
  "payload": { "code": "route_too_large", "message": "Route exceeds watch storage", "retryable": false }
}
```

Codes: `bad_request`, `unsupported_version`, `not_found`, `stale_location`,
`route_too_large`, `transfer_incomplete`, `timeout`, `internal`.

A malformed message is rejected without changing state. The receiver never
crashes the app on bad input.

## 7. Security and privacy

- The server binds to `127.0.0.1`; no LAN exposure.
- The spike has no authentication. Before Phase 2 ships, `/v1/*` requires a
  random per-install token (header `X-WN-Token`) and rejects requests without
  it. The token is never logged.
- The side service must not send the token to third parties; only the local
  endpoint receives it.
- No analytics and no third-party endpoints by default. The backend URL is a
  user setting.

## 8. Open questions (must be answered by spikes)

1. Can the side service fetch `http://127.0.0.1` at all? Cleartext policy?
2. How long does the side service live when the Zepp app is backgrounded?
3. What is the real ZML chunk payload ceiling and throughput?
4. What is the watch's per-app storage quota (no API on API_LEVEL 4.2)?
5. Does `setPageBrightTime` keep the page alive reliably for a 30-minute walk?
