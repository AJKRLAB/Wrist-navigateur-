# Wrist Navigator — Technical Feasibility

Status: **Phase 1 research + spike implementation — real-device validation pending**
Date: 2026-12-09
Target: **Amazfit Active 2 Premium** + Android companion app
Sources: official Zepp OS docs (`docs.zepp.com`, API_LEVEL 4.2 / Zepp OS 5.0), OSMF
policies, project sites. Every claim below is either **VERIFIED** (official docs)
or **UNVERIFIED** (must be tested on the real device).

---

## 1. Target device facts (VERIFIED from official device list)

| Item | Value |
|---|---|
| Device | Amazfit Active 2 (Round) — "Premium" variant (sapphire glass, leather + sport strap) |
| Zepp OS | 5.0 |
| Open capability level | **API_LEVEL 4.2** (not 5.0) |
| Display | Round, **466 × 466**, 353 PPI, AMOLED, sapphire glass (Premium) |
| Physical keys | 2 |
| Watchface preview | 314 × 314 |
| SecondaryWidget | Yes |
| Battery | 270 mAh; up to 10 days typical; **up to 21 h continuous GPS** |
| Sensors (relevant) | GPS/GNSS, compass, accelerometer, gyroscope, barometer |
| Device sources (round) | 8913152\*, 8913153, 8913155, 8913159, 10092800\*, 10092801, 10092803, 10092807 (\* = China) |

Known tooling gap: as of 2025, `zeus preview` did not emit all Active 2 Premium
device sources; using a base Active 2 source (e.g. 8913159) worked
([zepp-health discussion #415](https://github.com/orgs/zepp-health/discussions/415)).
Re-check before publishing: the current CLI on the dev machine is **Zeus 1.10.3**
and `zeus build` succeeds for the `active-2` target using source `8913159`.

Sources: [device list](https://docs.zepp.com/docs/reference/related-resources/device-list/),
[Amazfit Active 2 specs](https://us.amazfit.com/products/active-2-round).

---

## 2. VERIFIED watch capabilities

### 2.1 Location
- `@zos/sensor` **Geolocation**: WGS-84, `start()`, `stop()`, `getStatus()` (`A`/`V`),
  `getLatitude/getLongitude`, `onChange`, `onGnssChange` (satellites, signal, AGPS),
  `getEnabled`/`onEnableChange` (API 4.0).
- Permission code: `device:os.geolocation`, declared in `app.json`.
- Article: [Geolocation](https://docs.zepp.com/docs/reference/device-app-api/newAPI/sensor/Geolocation/)

### 2.2 Background execution (`App Service`)
- Runs with no UI after the user leaves the Mini Program; can keep running.
- **Cannot use high-power sensors, explicitly including Geolocation, Accelerometer, Gyroscope.**
- No UI, no timers; only `@zos/notification` to reach the user; single execution limited to 600 ms.
- Continuous run needs `device:os.bg_service` + runtime permission.
- Article: [App Service](https://docs.zepp.com/docs/guides/framework/device/app-service/)

**Consequence:** the watch cannot track GPS in the background. Navigation requires
the app UI to stay open/screen on, or the phone must be the location source.

### 2.3 Screen behavior
- By default, when the screen turns off the system **exits the Mini Program after 10 s**
  and returns to the watchface on wake.
- `setPageBrightTime({ brightTime })` keeps the page lit (range 1 s … 2 147 483 000 ms).
- `setWakeUpRelaunch({ relaunch: true })` reopens the same page after wake.
- Articles: [setPageBrightTime](https://docs.zepp.com/docs/reference/device-app-api/newAPI/display/setPageBrightTime/),
  [setWakeUpRelaunch](https://docs.zepp.com/docs/reference/device-app-api/newAPI/display/setWakeUpRelaunch/)

**Consequence:** a live navigation session must keep the screen on (battery cost),
and must persist state continuously for the relaunch case.

### 2.4 UI and map rendering
- **CANVAS widget (API 3.0+)**: lines, points, rects, ellipses, arcs, polygons,
  text, images; up to 3 stacked canvas layers; click events; `clear()`.
  Article: [CANVAS](https://docs.zepp.com/docs/reference/device-app-api/newAPI/ui/widget/CANVAS/)
- **IMG widget**: PNG (24/32-bit) with rotation, alpha, scaling.
  Article: [IMG](https://docs.zepp.com/docs/reference/device-app-api/newAPI/ui/widget/IMG/)
- There is **no native map component** and no documented routing engine on the watch.
- PNG files must be converted before the device app can show them:
  side service `image.convert` ("Device App can not show png images due to the
  limitation of device").
  Article: [Image Convert](https://docs.zepp.com/docs/reference/side-service-api/image-convert/)

**Consequence:** a watch map must be drawn by us: either simplified vector streets
via CANVAS, or converted raster tiles via CANVAS/IMG. Both are **UNVERIFIED** for
performance and memory on the real watch.

### 2.5 Storage
- Mini Program file system: `/assets` (read-only) and per-app `/data` (read/write).
  Article: [File System](https://docs.zepp.com/docs/guides/framework/device/fs/)
- Key-value: `localStorage` (API 2.0/3.0), cleared on uninstall.
  Article: [LocalStorage](https://docs.zepp.com/docs/reference/device-app-api/newAPI/storage/localStorage/)
- **No documented per-app storage quota.** `getDataDiskInfo()` (partition capacity)
  is **API 5.0 → not available on API 4.2**.
  Article: [getDataDiskInfo](https://docs.zepp.com/docs/reference/device-app-api/newAPI/device/getDataDiskInfo/)

**Consequence:** available storage must be measured empirically; route/tile budgets
must be configurable and fail gracefully.

### 2.6 Phone ↔ watch communication
- Official architecture: **Device App ↔ Side Service** over BLE via the Zepp app.
  - Side Service is JavaScript **running inside the Zepp app**, not native Android code.
  - Messaging API is binary only; developer serializes/parses. ZML wraps it
    (`this.request`, `this.call`, `onRequest`, `onCall`), timeout default 60 s.
  - The watch must initiate the connection; phone→watch messages before the handshake are lost.
  - Side Service can perform `fetch()` (URL/method/headers/body) and
    `network.downloader` (files into `data://`), plus `transferFile` to the device app
    and `image.convert`.
  - Articles: [Architecture](https://docs.zepp.com/docs/guides/architecture/arc/),
    [Messaging](https://docs.zepp.com/docs/reference/side-service-api/messaging/),
    [Fetch](https://docs.zepp.com/docs/reference/side-service-api/fetch/),
    [TransferFile](https://docs.zepp.com/docs/reference/side-service-api/transfer-file/),
    [Download File](https://docs.zepp.com/docs/reference/side-service-api/download-file/),
    [ZML API](https://zepp-health.github.io/zml/api)
- **No official API lets a third-party native Android app talk to a Mini Program directly.**
- BLE central (`mst*`, API 3.0+) lets the watch connect to BLE peripherals as Master —
  a documented capability, but using it against a custom Android GATT server is
  **UNVERIFIED** and contrary to the spec's warning.
  Articles: [BLE Central](https://docs.zepp.com/docs/guides/framework/device/ble-central/),
  [mstConnect](https://docs.zepp.com/docs/reference/device-app-api/newAPI/ble/mstConnect/)

### 2.7 Other relevant facts
- Workout Extension exists (Zepp OS 3.5+) but is **not available on Active 2**;
  supported devices are T-Rex 3, Cheetah Pro/Round/Square, T-Rex Ultra, Falcon.
  Article: [Workout Extension](https://docs.zepp.com/docs/guides/workout-extension/intro/)
- VS Code Zepp OS extension is **deprecated**; use the Zeus CLI.
  Article: [VS Code Extension](https://docs.zepp.com/docs/guides/tools/vscode-extension/)

---

## 3. Unsupported or unverified features

| Feature | Verdict | Evidence / alternative |
|---|---|---|
| Direct Android app ↔ watch BLE data channel | **Not officially supported** | No documented API; side service is the official path |
| Watch-side route calculation | **Not supported** | No routing engine/API; phone must calculate |
| Background watch GPS during screen-off | **Not possible in App Service** | Geolocation is forbidden in App Service |
| Native interactive map on watch | **Not available** | Must render via CANVAS; feasibility spike required |
| Offline map tiles for the watch | **Possible only as our own format** | Raster tiles must be converted; no native map store |
| Offline voice guidance on watch | **Not available** | No TTS API documented; haptics/text only |
| Workout Extension integration | **Not on Active 2** | Device list on Workout Extension page |
| `getDataDiskInfo` storage query | **Not on API 4.2** | Requires API 5.0 |
| Side Service `fetch` to `http://127.0.0.1` | **UNVERIFIED** | Needs on-device spike; cleartext/loopback policy unknown |
| Side Service stays alive in background | **UNVERIFIED** | Needs on-device spike incl. Doze/battery saver |
| BLE messaging payload size / throughput | **UNVERIFIED** | ZML timeout 60 s; chunking must be designed and measured |
| Watch storage quota / canvas memory limits | **UNVERIFIED** | Measure on real watch; no documented numbers |

---

## 4. Recommended architecture

### 4.1 Chosen bridge (pending spike): phone-hosted localhost HTTP

```
┌────────────────────────────── Android phone ──────────────────────────────┐
│  Wrist Navigator (Kotlin)                                                 │
│  • MapLibre map, search, routing client, navigation FGS, GPS               │
│  • Local HTTP server bound to 127.0.0.1:<port>                            │
│        ▲                                                                  │
│        │ fetch/poll (loopback)                                            │
│  Zepp app (Side Service, JS)  ── BLE / ZML ──►  Watch Mini Program        │
└───────────────────────────────────────────────────────────────────────────┘
```

- The side service polls a versioned JSON endpoint (`/v1/state?since=…`) and pushes
  deltas to the watch with ZML; the watch requests a full route once at start.
- Fallback if loopback/HTTP is blocked: a user-configurable relay URL
  (self-hosted HTTPS service) with the same protocol.
- **Experimental fallback:** watch BLE central (`mst*`) → Android GATT server.
  Only pursued if the localhost bridge fails and the spike proves it.

### 4.2 Why not the other options
- Cloud relay as the *only* path adds hosting, latency, privacy concerns, and an
  account/keys surface. Kept as configurable fallback, not the default.
- Android BLE GATT direct is undocumented for this use and risks interfering with
  the Zepp connection; it is a fallback, not the baseline.

### 4.3 Watch map strategy (phased, all experimental until measured)
1. **Tier 0 — no map (must work):** route-relative arrow, next-turn text, distance,
   progress, off-route/arrival states. This is always available.
2. **Tier 1 — vector streets (target):** phone decodes OSM vector tiles around the
   position/route, simplifies to polylines (local metre coordinates), sends compact
   binary chunks; watch draws streets + route on CANVAS. Supports pan/zoom by
   requesting a new window; cache in `/data` for offline follow.
3. **Tier 2 — raster tiles (fallback):** phone/side service converts PNG tiles and
   transfers them; watch draws with `canvas.drawImage`. Higher storage, lower
   flexibility.
4. **Tier 3 — phone-rendered snapshots (last resort):** explicitly labelled as
   non-interactive; not a substitute for the map requirement.

### 4.4 Watch navigation states
Idle · Waiting for phone · Connecting · Route received · Ready · Navigating ·
Recalculating · Off route · GPS unavailable · Connection lost · Arrived · Stopped.
Each state has text + color + haptic defined in `shared/protocol`.

### 4.5 Protocol (v1, see `documentation/COMMUNICATION_PROTOCOL.md` later)
Envelope: `{ v, type, id, ts, seq, payload }`; types: CONNECT, DISCONNECT,
ROUTE_REQUEST/RESPONSE/UPDATE, LOCATION_UPDATE, NAVIGATION_START/STOP/PROGRESS,
OFF_ROUTE, REROUTE_REQUEST/RESPONSE, HEARTBEAT, ERROR. JSON for control; compact
binary (delta-encoded int32/int16) for geometry; chunking with reassembly and
duplicate/out-of-order handling; idempotent handlers; monotonic seq; stale-location
guard (reject fixes older than 5 s or accuracy > 50 m as "live").

---

## 5. Mapping, geocoding, routing selection

### 5.1 Map display (Android)
- **MapLibre Native Android** (BSD-2), interactive vector/raster map, offline regions
  via the SDK's offline manager. Renders the route, markers, alternatives, attribution.
  Source: [maplibre-native](https://github.com/maplibre/maplibre-native)
- **OSM tile policy forbids bulk download/prefetch from tile.openstreetmap.org.**
  Therefore offline maps cannot legally come from the public OSM tile server.
  Source: [OSMF Tile Usage Policy](https://operations.osmfoundation.org/policies/tiles/)
- Offline packs must come from a **self-hosted tile server** (OpenMapTiles/Protomaps
  style) or a provider whose terms allow downloads. The app will expose a configurable
  tile/style URL; default dev setup ships Docker instructions, not a public endpoint
  with bulk download.

### 5.2 Geocoding
- **Photon** (self-hosted, OSM-based) for autocomplete + search.
- Public **Nominatim** is acceptable only for low-volume, user-triggered manual search:
  max 1 req/s, valid User-Agent, attribution, switchable endpoint, no bulk/periodic
  requests. Autocomplete against public Nominatim is not acceptable for production.
  Source: [Nominatim Usage Policy](https://operations.osmfoundation.org/policies/nominatim/)

### 5.3 Routing
| Engine | License | Android/offline | Notes |
|---|---|---|---|
| **OSRM** | BSD-2 | server; self-host profiles car/bike/foot | **Selected for online MVP** |
| GraphHopper | Apache-2.0 | Java library, can run on device | **Selected for offline-route spike** |
| Valhalla | MIT | server; mobile bindings exist | alternative, not selected now |
| BRouter | GPL (verify) | proven offline Android routing | fallback for offline spike |

- Online MVP: self-hosted OSRM with `car`, `bike`, `foot` profiles; route response
  with full geometry + steps; alternatives where the profile supports it.
- No paid routing/geocoding APIs. No demo public endpoints promised as production.
- Watch **never** calculates routes; phone does.

---

## 6. Android application plan (summary)

- Kotlin + Jetpack Compose, single-activity; MVVM; Room for saved places/routes/search
  history; DataStore for settings; WorkManager for downloads.
- MapLibre Android for the map; offline region download manager; visible OSM attribution.
- Foreground service (`location`) for navigation; precise location permission with
  rationale; battery-optimization guidance; no background location without need.
- Navigation engine: progress along polyline, next maneuver, distance-to-turn,
  remaining distance/time, ETA, off-route detection
  (>40 m cross-track for 3 consecutive fixes with accuracy <30 m), reroute.
- Permissions: `INTERNET`, `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION`,
  `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_LOCATION`, `POST_NOTIFICATIONS`.
- Privacy: local storage by default; no analytics; document every third-party endpoint;
  no embedded secrets; configurable server URLs.

---

## 7. Battery and performance constraints (verified constraints, unverified numbers)

- Watch navigation requires the screen to stay on (verified exit-after-10 s behavior);
  the 21 h continuous-GPS rating is the absolute upper bound, real mixed use will be lower.
- Prefer **phone GPS** as the primary location source (spec allows it); watch GPS is an
  optional experimental source and cannot run in the background.
- Throttle map redraws (e.g. 1–5 Hz depending on speed), batch canvas updates,
  avoid animations, send location deltas at adaptive intervals (1 s moving, 10 s idle).
- Measure on the real watch: frame time, memory, storage, BLE throughput, battery
  drain per 10 min of navigation.

---

## 8. Risks and mitigations

| # | Risk | Impact | Mitigation |
|---|---|---|---|
| R1 | Side service cannot reach `127.0.0.1`/cleartext HTTP | Primary bridge fails | Spike first; fallback to HTTPS relay or BLE GATT |
| R2 | Zepp app kills side service in background | Updates stop | Foreground Zepp app guidance; heartbeat + reconnect; local cache on watch |
| R3 | Canvas map too slow / memory heavy | No real map | Tier 0 fallback; limit segments; measured budgets; raster fallback |
| R4 | Watch storage too small for offline maps | Offline map limited | Measure quota; route-only offline; region size caps |
| R5 | BLE payload limits / latency | Slow route sync | Chunking, compression, file transfer for large payloads |
| R6 | Premium device sources missing in Zeus | Cannot preview/install | Base Active 2 source fallback; test current CLI |
| R7 | OSM public services policy violations | Blocked service / legal | Self-host tiles/routing/geocoding; attribution; no bulk public downloads |
| R8 | Phone manufacturer kills FGS | Navigation stops | Battery-optimization onboarding; persistent notification; wake locks scoped |
| R9 | Watch screen-on drains battery | Short sessions | User-visible estimate; screen brightness control; pause/resume |
| R10 | Offline routing on phone too heavy | Feature missing | GraphHopper small-region spike; otherwise mark unsupported with clear UX |

---

## 9. Features that require real-device testing (not emulator)

1. Side-service loopback fetch (HTTP/HTTPS, cleartext policy, port binding).
2. Side-service lifetime while Zepp app is backgrounded / screen off / Doze.
3. ZML throughput, latency, timeouts and payload limits.
4. Canvas rendering frame time with real road geometry; memory ceiling.
5. Watch storage quota and file write limits.
6. PNG conversion + canvas image drawing quality/size.
7. Background BLE central (`mst*`) coexistence with the Zepp connection (fallback).
8. GPS accuracy, cold start, tunnel/urban canyon behavior.
9. Screen-on battery drain per 10/30/60 min.
10. Haptic/notification behavior during navigation.
11. App relaunch after screen-off (`setWakeUpRelaunch`) state restoration.
12. Premium install/preview with the current Zeus CLI and device sources.

---

## 10. Decisions needed from the owner

1. **Hosting:** are you willing to run a small self-hosted stack (tiles + OSRM +
   Photon) via Docker for real use, or should the app ship with configurable
   endpoints and a "demo only" default?
2. **Bridge priority:** approve the localhost side-service bridge as primary and the
   BLE GATT path as an experimental fallback (spike both in Phase 1)?
3. **Offline scope:** is "saved route following + cached vector streets" acceptable as
   the offline MVP, with offline rerouting marked experimental?
4. **Signing/devices:** do you have the watch in Developer Mode + a Zepp developer
   account, and an Android phone for testing? (Required for Phase 3+.)
5. **Licensing:** is GPL (BRouter) acceptable if it proves the only workable offline
   router, or must everything stay permissive?

---

## 11. Reference links

- Zepp OS docs: <https://docs.zepp.com/docs/>
- Device list: <https://docs.zepp.com/docs/reference/related-resources/device-list/>
- Architecture: <https://docs.zepp.com/docs/guides/architecture/arc/>
- Geolocation: <https://docs.zepp.com/docs/reference/device-app-api/newAPI/sensor/Geolocation/>
- App Service: <https://docs.zepp.com/docs/guides/framework/device/app-service/>
- CANVAS: <https://docs.zepp.com/docs/reference/device-app-api/newAPI/ui/widget/CANVAS/>
- Side Service Messaging: <https://docs.zepp.com/docs/reference/side-service-api/messaging/>
- Fetch: <https://docs.zepp.com/docs/reference/side-service-api/fetch/>
- ZML: <https://zepp-health.github.io/zml/api>
- BLE Central: <https://docs.zepp.com/docs/guides/framework/device/ble-central/>
- app.json: <https://docs.zepp.com/docs/reference/app-json/>
- OSMF Tile Policy: <https://operations.osmfoundation.org/policies/tiles/>
- Nominatim Policy: <https://operations.osmfoundation.org/policies/nominatim/>
- MapLibre Native: <https://github.com/maplibre/maplibre-native>
- OSRM: <https://project-osrm.org/>
- GraphHopper: <https://github.com/graphhopper/graphhopper>
- Valhalla: <https://valhalla.github.io/valhalla/>
- BRouter: <https://brouter.de/brouter/>

---

## 12. Spike implementation status (code exists, device proof pending)

| Area | Implemented | Verified here | Still required |
|---|---|---|---|
| Protocol v1 | JSON Schema, JS helpers, UTF-8 byte chunking, 17 Node tests | **YES** — `node --test` | Android/Kotlin model parity in P2 |
| Android bridge | NanoHTTPD on `127.0.0.1:8765`, `/v1/ping`, `/v1/state`, `/v1/route/{id}`, JVM HTTP test | **PARTIAL** — JVM endpoint test, not yet a device run | Build/test on this machine; real phone + side service |
| Watch side service | ZML `BaseSideService`, fetch loopback, ping/state/route methods | **NO** — builds only | Real Zepp app: loopback reachability, cleartext, lifetime |
| Watch UI | Status page, nav shell, **CANVAS benchmark** with 300 streets | **NO** — builds only | Real watch: fps, memory, 5-minute stability |
| Toolchain | Node 22.23.2, Zeus 1.10.3, JDK 17.0.21.1, SDK 35, Gradle 8.9 | **YES** — versions and watch build | Android build/test; `zeus preview` install |
| Backend | Andorra OSRM foot/bike/car, Photon, raster tiles, compose + script | **NO** — Docker absent | `docker compose` smoke tests |

**Do not promote any of these to phase gates until the device rows pass.** The
gate remains: loopback bridge works on the real watch, and the canvas page
sustains the measured target without crashing.
