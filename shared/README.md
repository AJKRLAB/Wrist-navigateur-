# Shared protocol

Code and fixtures shared by the Android app, the Zepp OS side service, and the
watch. **No UI and no platform APIs live here** — only the message contract and
pure functions.

```
protocol/
  schema/v1.json          JSON Schema for envelopes and payloads
  js/protocol.mjs         Envelope validation, chunking, freshness helpers
  test/protocol.test.mjs  Node tests (17 total with shared/geo)
  examples/route.sample.json
geo/
  geo.mjs                 Distance, projection, progress, turn text, off-route
  test/geo.test.mjs
```

Run the tests from the repository root:

```powershell
node --test shared/geo/test/geo.test.mjs shared/protocol/test/protocol.test.mjs
```

## Rules

- Coordinates are `[latitude, longitude]` in WGS-84 degrees.
- Every message has `v`, `type`, `id`, `ts`, `payload`; state messages add
  `seq`.
- `id` is used for dedupe and `replyTo`; `seq` is the stream cursor.
- Live location requires age ≤ 5 s **and** accuracy ≤ 50 m.
- Route chunks are base64 UTF-8 JSON; reassembly is all-or-nothing.
- Unknown message types, bad coordinates, and malformed chunks are rejected
  without changing navigation state.

The full description is `../documentation/COMMUNICATION_PROTOCOL.md`. The
Android implementation uses `org.json` for now; a generated Kotlin model will
be added with the Phase 2 navigation repository so the schema stays the single
source of truth.
