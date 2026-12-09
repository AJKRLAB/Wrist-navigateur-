# CONTINUE_HERE — Wrist Navigator handoff

> **Read this file first.** It is the single entry point for the next AI/engineer
> continuing this project. It states exactly what is done, how to run it, what is
> left, and the decisions already made. Keep it updated when you finish work.

Last updated: 2026-12-09 (session: real-data MVP build, Morocco-only).

---

## 1. What this project is

**Wrist Navigator** = phone-guided navigation for the **Amazfit Active 2 Premium**
(Zepp OS 5 / API_LEVEL 4.2, 466×466):
- Android companion app (Kotlin + Compose) — search, route, map preview, bridge server
- Zepp OS Mini Program for the watch (ZML, CANVAS map) — real street map + blue route + live location
- Phone→watch link: loopback HTTP server on the phone, Zepp Side Service fetches it, ZML relays to watch
- Real data stack (open/free): Nominatim geocoding → OSRM routing → OSM main API street geometry
- Morocco-only scope; default start = Marrakech medina (31.6295, -7.9811)

Repo root: `C:\Users\pcuse\Downloads\wrist navigator` (git repo, remote `origin` = https://github.com/AJKRLAB/Wrist-navigateur-.git, not yet pushed)

---

## 2. Toolchain (all installed, verified)

| Tool | Version | Where |
|---|---|---|
| Node.js | 22.23.2 | `node --version` |
| npm | 12.2.3 | `npm --version` (needs PowerShell execution policy bypass or `cmd /c`) |
| Zeus CLI | 1.10.3 | `npx --no-install zeus --version` |
| JDK | Temurin 17.0.21.1 | `%LOCALAPPDATA%\wristnav-tools\jdk\jdk-17.0.21.1+2\bin\java.exe` |
| Android SDK 35 | build-tools 35.0.0 | `%LOCALAPPDATA%\wristnav-tools\android-sdk` |
| Gradle wrapper | 8.9 | `android/gradlew.bat` |

PowerShell execution policy blocks `npx`/npm scripts in pwsh. Use `cmd /c "..."` or
`pwsh -ExecutionPolicy Bypass -Command "..."` when running npm/npx/zeus.

---

## 3. What is DONE (this session)

### New files
- `shared/map/mapbuild.mjs` — reference map bundle builder: OSM XML parser, street extraction/filtering (major roads kept), Douglas–Peucker + decimate simplification, OSRM→protocol route conversion, nav panel computation (`computeNav`), `buildBundle()`, `capStreets()` (caps ~420 segments for watch canvas).
- `services/mapdata/integrations.mjs` — real clients: `geocode()` (Nominatim, `countrycodes=ma`), `reverseGeocode()`, `route()` (OSRM foot/bike/car, GeoJSON lon/lat→lat/lon), `streetData()` (OSM map XML), `localBbox()` (watch follow view), `viewBbox()`, `inMorocco()` validator.
- `services/mapdata/bridge.mjs` — Node HTTP server on 127.0.0.1:8765 serving the watch pipeline: `GET /v1/ping`, `GET /v1/bundle`, `GET /v1/state?since=<n>`, `POST /v1/location`, `POST /v1/destination`. Returns the same bundle shape the Android app will expose.
- `services/mapdata/serve.mjs` — CLI: `node services/mapdata/serve.mjs` (real online data) or `--fixture` (offline).
- `services/mapdata/fixtures.mjs` — deterministic Paris grid + OSRM route for tests (NOT real Morocco data — keep as test-only, consider a Morocco fixture later).
- `services/mapdata/realcheck.mjs` — manual real-data smoke test (Eiffel Tower example left in file — update to Morocco).
- `shared/map/test/mapbuild.test.mjs` — 6 unit tests (simplify, decimate, parse OSM, extract streets, routeFromOsrm, computeNav, buildBundle, bboxForRoute).
- `services/mapdata/test/bridge.test.mjs` — 5 bridge tests (ping, destination→bundle, state cursor, 400, 404).
- `CONTINUE_HERE.md` (this file).

### Verified real
- Nominatim geocoding: 200, Morocco filtered works
- OSRM routing: `code: Ok`, distance/duration/steps returned, maneuvers parsed into instructions (turn left, arrive, etc.)
- OSM main API: real street XML returned for a small bbox (~290 KB for Paris-sized box)
- Full real pipeline (livecheck): route 5166 m, 14 steps, 420 streets (capped), nav panel computed
- Unit tests: `node --test shared/map/test/mapbuild.test.mjs services/mapdata/test/bridge.test.mjs` → **13/13 pass**

### Pre-existing (Phase 1, already in repo, NOT verified on device)
- `android/` — loopback bridge spike (NanoHTTPD 127.0.0.1:8765, `/v1/ping`, `/v1/state`, `/v1/route/{id}`), 9 JVM tests pass, debug APK builds
- `watch/` — Zepp OS Mini Program: index page (bridge status + Test bridge), nav page (placeholder), spike page (CANVAS 300 synthetic streets), side service (fetches `/v1/ping`/`/v1/state`/`/v1/route` over ZML), `app.json` targets active-2 API 4.2 designWidth 466
- `shared/protocol/` — v1 JSON schema + JS helpers (validateMessage, chunkRoute/reassembleRoute, geo helpers) + 17 tests pass
- `backend/` — docker-compose (OSRM, Photon, tiles), NOT TESTED (no Docker)
- Docs: `TECHNICAL_FEASIBILITY.md`, `ARCHITECTURE.md`, `COMMUNICATION_PROTOCOL.md`, `DEVELOPMENT.md`, `PLAN.md`, `ROADMAP.md`, `README.md`

---

## 4. What is LEFT (in priority order)

### A. Android Phase 2 (immediate next) — do NOT skip

The Android app still only shows the Phase 1 bridge status screen (`MainActivity`). It needs:

1. **P2-01** Android project skeleton — already has build.gradle.kts (Kotlin+Compose, minSdk 26, SDK 35, nanohttpd dep). Good base.
2. **P2-03 Home screen** — "Where do you want to go?", search field, watch connection status, send-to-watch button, map preview.
3. **P2-04 Destination search** — query geocoding (Nominatim, Morocco-restricted) + results.
4. **P2-05 Map screen** — MapLibre Native interactive map (zoom/pan, markers, route line, attribution).
5. **P2-06 Routing client** — OSRM client producing the same protocol `route` shape as `routeFromOsrm()`.
6. **P2-07 Route planning UI** — route card (walk/cycle profiles), alternatives, Start button.
7. **P2-08 Bridge server** — upgrade `BridgeServer.kt` to serve `/v1/bundle`, `/v1/location`, `/v1/destination` (same as `bridge.mjs`), add per-install token guard (`X-WN-Token`), bind to Foreground Service so it survives screen off.
8. **P2-09 Send to watch** — POST route to the bridge, watch receives it via side service `route` method.
9. **P2-10 Settings** — units, map style, travel mode, voice, rerouting, offline manager, privacy, clear data.
10. **P2-11 Saved places/history** — Room storage.

Reference implementation to port to Kotlin: `shared/map/mapbuild.mjs` (algorithms) + `services/mapdata/bridge.mjs` (endpoints). Mirror `integrations.mjs` clients on Android (OkHttp to Nominatim/OSRM/OSM).

### B. Watch Phase 3
11. **P3-04 Side service** — add `bundle` method to `watch/app-side/index.js` (fetches `/v1/bundle`, replies to watch). Currently only ping/state/route.
12. **P3-07 Watch map** — replace `watch/page/nav/nav.page.js` placeholder with a real CANVAS map: draw streets (from `bundle.streets`), blue route line (`bundle.route.geometry`), destination marker, live blue location marker (`bundle.location`), next-turn panel (`bundle.nav`), recenter/follow mode, zoom.
13. **P3-08 Navigation panel** — next maneuver, distance to turn, remaining distance/ETA.
14. **P3-06 Route receive/storage** — persist route in `/data`, survive restart.
15. **P3-09 Location source** — phone primary via `location` messages from side service; watch GPS experimental toggle.

### C. Real-device validation (cannot do here — no watch/phone)
- P1-03 loopback bridge on real watch (side service → `http://127.0.0.1:8765` over ZML)
- P1-05 canvas fps/memory on watch (≥10 fps, stable 5 min)
- P1-06 storage quota, ZML payload ceiling, screen-on drain
- P2-12 / P3-11 phase close-out on device

### D. Offline (Phase 5) — after Android+Watch MVP
- Offline route following (saved route), cached vector streets around route
- Offline routing decision (GraphHopper vs BRouter license)

---

## 5. How to run / verify (continue from here)

Run from repo root `C:\Users\pcuse\Downloads\wrist navigator`:

```
# 1) Unit tests (offline, fast)
node --test shared/geo/test/geo.test.mjs shared/protocol/test/protocol.test.mjs shared/map/test/mapbuild.test.mjs services/mapdata/test/bridge.test.mjs
# expect: 30 tests pass (17 protocol/geo + 13 map/bridge)

# 2) Real-data pipeline smoke test (online)
node services/mapdata/realcheck.mjs
# expect: route + streets + nav computed from real Nominatim/OSRM/OSM

# 3) Bridge simulator (online or fixture)
node services/mapdata/serve.mjs                 # real data, port 8765
node services/mapdata/serve.mjs --fixture       # offline fixtures
# then: curl http://127.0.0.1:8765/v1/ping
#       curl -X POST http://127.0.0.1:8765/v1/location -d '{"lat":31.6295,"lon":-7.9811}'
#       curl -X POST http://127.0.0.1:8765/v1/destination -d '{"query":"Jemaa el-Fnaa"}'
#       curl http://127.0.0.1:8765/v1/bundle

# 4) Android build/test
$env:JAVA_HOME = "$env:LOCALAPPDATA\wristnav-tools\jdk\jdk-17.0.21.1+2"
$env:ANDROID_HOME = "$env:LOCALAPPDATA\android-sdk"
cd android; .\gradlew.bat :app:testDebugUnitTest .\gradlew.bat :app:assembleDebug
# expect: 9 JVM tests pass, APK produced

# 5) Watch package
cd watch; npm install; npx --no-install zeus build   # writes watch/dist/*.zab
```

Windows PowerShell tip: `npm`/`npx` are blocked by execution policy — use
`cmd /c "npm ..."` or `pwsh -ExecutionPolicy Bypass -Command "..."`.

---

## 6. Key decisions already made (don't re-litigate)

- **Transport**: Android is the HTTP server on `127.0.0.1`; Zepp Side Service polls it; ZML to watch. No direct Android→watch socket. Loopback first; HTTPS relay / BLE are fallbacks only if loopback fails on device.
- **Routing/geocoding**: self-hosted preferred; for MVP the public demo servers (OSRM router.project-osrm.org, Nominatim) are used *with a descriptive User-Agent and low volume*. Watch never calculates routes.
- **Map**: watch has no native map component → `CANVAS` renders real streets from OSM XML (Tier 1). Tier 0 = instruction/distance panel without map if canvas too slow. ~420 street segments is the measured-safe budget.
- **Location source**: phone FGS is primary; watch GPS experimental foreground-only. Stale/accuracy rules enforced in protocol (`isStaleLocation`, accuracy ≤ 50 m).
- **Morocco-only**: geocoding restricted via `countrycodes=ma`; default start Marrakech. Reject destinations outside `MOROCCO_BBOX`.
- **Protocol**: shared/protocol/schema/v1.json (envelope v=1, types route_push/route_chunk/route_commit/location/nav_state/error). No invented Zepp APIs.
- **No fake navigation**: real map data required; synthetic maps don't count as MVP.

---

## 7. Files to touch next (checklist)

- [ ] `services/mapdata/realcheck.mjs` — swap Eiffel Tower → Jemaa el-Fnaa / Marrakech
- [ ] `services/mapdata/fixtures.mjs` — optional: replace Paris fixture with Morocco grid (test-only)
- [ ] `android/app/src/main/java/dev/wristnav/app/bridge/BridgeServer.kt` — add `/v1/bundle`, `/v1/location`, `/v1/destination`
- [ ] `android/app/src/main/java/dev/wristnav/app/MainActivity.kt` — replace bridge status screen with real nav UI (search, map, route card, start)
- [ ] New Android modules: `data/`, `domain/`, `maps/`, `routing/`, `communication/` (per PLAN.md)
- [ ] `watch/app-side/index.js` — add `bundle` method
- [ ] `watch/page/nav/nav.page.js` — real CANVAS map from `bundle`
- [ ] `PLAN.md` / `README.md` / `ROADMAP.md` — update statuses after each task
- [ ] Commit after each completed task (small, meaningful commits)

---

## 8. Known risks / open questions

1. **Loopback on watch**: side service fetching `http://127.0.0.1:8765` is UNVERIFIED on real Zepp OS. If blocked → HTTPS relay or BLE GATT spike (P1-04).
2. **Watch canvas performance**: 300-420 segments at ≥10 fps is assumed from spike; must measure on real Active 2 (P1-05).
3. **Side service lifetime**: Zepp app backgrounding may kill it; reconnect + last-known-state UX needed (P4-06).
4. **No Docker** on this machine → backend stack (OSRM/Photon/tiles) UNTESTED. For MVP, public demo servers suffice but respect rate limits.
5. **Morocco-only** limits search/routing outside Morocco — documented as scope.
6. **No real hardware session** yet → anything performance/GPS/battery-related cannot be verified here; mark `NOT TESTED` honestly.

---

Good luck. The repo is clean, tests pass, and the real-data pipeline is proven in Node. The next session should start with Android P2-03 → P2-08, then watch P3-07.
