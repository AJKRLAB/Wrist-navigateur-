# Architecture Decision Record (draft)

Status: **proposed — accepted only after the Phase 1 device spikes pass.**
Date: 2026-12-09. Supersedes: none.

This ADR records the decisions that shape the code. It is deliberately short;
the evidence and citations are in `TECHNICAL_FEASIBILITY.md`.

## 1. Context

- Target watch: Amazfit Active 2 (Round), API_LEVEL 4.2, 466×466, 2 keys,
  no native map component, no background geolocation in App Service.
- The watch can only talk to the phone through the **Side Service** running in
  the Zepp app (ZML / Messaging API). A native Android app cannot open a direct
  socket to a Mini Program.
- The watch must keep its screen on during navigation; the phone is the
  practical GPS and routing device.
- Public OSM tile/Nominatim services have usage policies that rule out bulk
  downloads. Offline data must be self-hosted or explicitly authorized.

## 2. Decisions

### D1 — Bridge: loopback HTTP first, relay fallback, BLE experimental

- Android hosts a versioned JSON HTTP server on `127.0.0.1`.
- The Zepp Side Service polls it with `fetch()` and relays over ZML.
- If loopback/cleartext is blocked, the same protocol runs over a
  user-configurable HTTPS relay.
- The watch BLE central (`mst*`) → Android GATT server path is a **separate,
  experimental spike** and is not the baseline.
- The watch initiates the ZML connection; server→watch pushes wait for
  `hello`/`watch_ready`.

**Why:** it is the only documented path; it keeps routing on the phone and
allows the protocol to be tested without Android/watch coupling.

**Consequences:** the side service lifetime and cleartext behavior are the top
risks. If D1 fails, the gate chooses relay or BLE before Phase 2.

### D2 — Watch rendering: Tier 0 always, Tier 1 target, Tier 2 fallback

- **Tier 0 (always works):** turn arrow, instruction, distance to next turn,
  remaining distance/time, progress, off-route/connection states.
- **Tier 1 (target):** phone decodes map data around the position/route,
  simplifies it to local metre polylines, sends compact chunks; watch draws
  streets + route on `CANVAS`.
- **Tier 2 (fallback):** raster tiles converted by the side service and drawn
  with `canvas.drawImage`.
- **Tier 3 (last resort, clearly labelled):** phone-rendered snapshots are not
  an interactive map and are not called one.

**Why:** there is no native map. Tier 0 guarantees a usable navigator even if
canvas performance is insufficient.

**Consequences:** the canvas benchmark (P1-05) decides whether Tier 1 is
viable. No promise of offline tiles until P1-06 measures storage.

### D3 — Android map: MapLibre Native + self-hosted/authorized tiles

- MapLibre Native Android (BSD-2) for the interactive map.
- Styles/tiles come from a configurable endpoint; the dev stack uses a
  self-hosted raster server for Andorra.
- OSM attribution is always visible.
- Public `tile.openstreetmap.org` is never bulk-downloaded or prefetched.

**Why:** open source, offline-region support, no paid API, legal OSM use.

**Consequences:** the app must ship without a secret tile key and must let the
user change the endpoint. Offline region size is bounded by the source's terms.

### D4 — Routing and geocoding: self-hosted OSRM + Photon

- Online MVP: self-hosted OSRM with foot/bike/car profiles.
- Geocoding/autocomplete: self-hosted Photon; public Nominatim only for
  low-volume, user-triggered manual search.
- No routing on the watch. The phone calculates and sends the route.
- Offline routing on Android is a Phase 5 spike (GraphHopper preferred,
  BRouter only if its license is accepted).

**Why:** no paid APIs, predictable quotas, and the route model maps cleanly to
the protocol.

### D5 — Location source: phone primary, watch optional

- Phone FGS location is the primary source for navigation and watch updates.
- Watch GPS is an experimental, foreground-only toggle; it cannot run in the
  background.
- Stale/accuracy rules are enforced in the protocol, not just the UI.

### D6 — Offline scope: route + cached streets first

- Offline MVP: saved route following with cached vector streets around the
  route; progress still needs a location source (phone).
- Offline rerouting is **experimental** and may be marked unavailable.
- Every offline claim is tested with the network physically off.

### D7 — Module boundaries

```
shared/        protocol schema, pure JS helpers, fixtures (no platform APIs)
android/       Kotlin app; consumes the protocol via org.json/typed models
watch/         Zepp OS pages + side service; consumes the protocol over ZML
backend/       self-hosted OSRM/Photon/tiles; no app code
documentation/ decisions, evidence, runbooks
```

Android and watch code never import each other. Changes to the wire format
start in `shared/protocol` and its tests.

## 3. Open decisions

1. HTTPS relay hosting (owner-provided or none) if loopback fails.
2. Whether GPL BRouter is acceptable for offline routing.
3. Storage budget for cached streets on the watch (needs P1-06).
4. Whether the watch map is Tier 1 or Tier 0-only for the MVP.

## 4. Consequences / risks accepted

- The watch screen stays on; battery life is worse than a normal watchface.
- The side service is not guaranteed to survive backgrounding; reconnect and
  last-known-state UX are required.
- Canvas rendering is unproven until measured; Tier 0 is the safety net.
- Self-hosting is required for lawful offline maps; there is no free public
  bulk tile source.
