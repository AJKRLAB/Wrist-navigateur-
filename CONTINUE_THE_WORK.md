# CONTINUE_THE_WORK

> Handoff file for the next AI/engineer. Read this first. It supersedes
> `CONTINUE_HERE.md` (older snapshot). Update it when you finish work.

Last updated: 2026-12-09, late session. Repo root: `C:\Users\pcuse\Downloads\wrist navigator`.

---

## 1. Where the project stands

**Wrist Navigator** = Android companion app + native Zepp OS Mini Program for the
Amazfit Active 2 Premium (466×466, API_LEVEL 4.2). The phone does GPS, geocoding,
routing and navigation math; the watch only renders what the phone sends.
Morocco-only scope; default start = Marrakech medina (31.6295, -7.9811).

### Verified working (evidence in this session)
- **Node reference pipeline** (real data): Nominatim → OSRM → OSM streets →
  bundle + nav panel. Live run Marrakech → Koutoubia: route 2748 m, 16 steps,
  310 real streets, no errors.
- **Node tests: 30/30 pass**:
  `node --test shared/geo/test/geo.test.mjs shared/protocol/test/protocol.test.mjs shared/map/test/mapbuild.test.mjs services/mapdata/test/bridge.test.mjs`
- **Watch ZAB builds**: `cd watch; npx --no-install zeus build` →
  `watch/dist/*.zab` (~107 KB). Includes the new real-map `nav.page.js`
  (BasePage/ZML + CANVAS), side-service `bundle` method, index/spike pages.
- **CI delivers both packages**: `.github/workflows/ci.yml` uploads
  `watch-package` (`.zab`) and `android-debug-apk` (APK) as artifacts, and now
  runs the map/bridge Node suites too.
- **Morocco-only geocoding**: Nominatim restricted with `countrycodes=ma` in
  `services/mapdata/integrations.mjs` (Node) and `RouteRepository.kt` (Android).

### Built but NOT yet verified
- **Android APK**: Phase 2 UI + bridge + route repository are written, but the
  Kotlin compile had not succeeded at handoff time. See §3 for the current build
  state, the memory workaround, and the exact next command.
- **Phone ↔ watch round trip**: side service fetches the Android loopback
  server and relays over ZML. This is UNVERIFIED on real hardware (needs the
  watch + phone). Do not mark it working until it runs on device.

---

## 2. What exists (file map)

```
android/app/src/main/java/dev/wristnav/app/
  MainActivity.kt              Compose UI: bridge status, search field, route card,
                               Start-navigation and location-permission buttons
  bridge/BridgeServer.kt       NanoHTTPD on 127.0.0.1:8765: /v1/ping, /v1/state,
                               /v1/route/{id}, /v1/bundle, POST /v1/location, POST /v1/destination
  bridge/BridgeState.kt        Thread-safe state: route, bundle, location, nav seq
  navigation/RouteRepository.kt Real-data client: Nominatim (MA) + OSRM + OSM XML,
                               OSM XML parser, street simplify/cap, nav panel
watch/
  app-side/index.js            Side service: ping / state / route / bundle via ZML
  page/nav/nav.page.js         CANVAS map: streets, blue route, destination,
                               live location marker, next-turn panel, follow toggle
  page/index/index.page.js     Status page + Test bridge
  page/spike/spike.page.js     CANVAS benchmark (300 synthetic streets)
shared/
  map/mapbuild.mjs             Reference pipeline (mirrored by Kotlin): OSM parse,
                               simplify, cap, OSRM→route, computeNav, buildBundle
  protocol/…                   v1 schema + JS helpers + tests
services/mapdata/
  integrations.mjs             Nominatim (MA) / OSRM / OSM clients
  bridge.mjs                   Node HTTP server with the same endpoints as Android
  serve.mjs                    CLI: `node services/mapdata/serve.mjs [--fixture]`
  realcheck.mjs                Live smoke test (Marrakech → Koutoubia)
  test/bridge.test.mjs         5 offline HTTP tests
CONTINUE_THE_WORK.md           This file
CONTINUE_HERE.md               Older handoff snapshot (superseded)
PLAN.md / ROADMAP.md / README.md / documentation/…  Project plan and docs
```

---

## 3. Android build state (most important next step)

The Windows workspace has a **locked `android/app/build` directory** (a known
issue documented in `documentation/DEVELOPMENT.md`). Builds are therefore run
from a clean copy at `%TEMP%\wristnav-build`.

Also, the Gradle daemon crashed with the default 2 GB heap; the working setting
in the clean copy is:

```
# %TEMP%\wristnav-build\android\gradle.properties
org.gradle.jvmargs=-Xmx1536m -Dfile.encoding=UTF-8
android.useAndroidX=true
kotlin.code.style=official
android.nonTransitiveRClass=true
org.gradle.daemon=false
org.gradle.parallel=false
```

`local.properties` must be UTF-8 with no trailing space:
`sdk.dir=C:/Users/pcuse/AppData/Local/wristnav-tools/android-sdk`

Toolchain:
```
$env:JAVA_HOME   = "$env:LOCALAPPDATA\wristnav-tools\jdk\jdk-17.0.21.1+2"
$env:ANDROID_HOME = "$env:LOCALAPPDATA\wristnav-tools\android-sdk"
```

**Next command** (in `%TEMP%\wristnav-build\android` after syncing the latest
`android/app/src` from the repo):

```
.\gradlew.bat :app:assembleDebug --no-daemon
```

At handoff, a compile run was in flight after these fixes were applied:
- `MainActivity`: missing `Row` import.
- `RouteRepository`: JSONArray→List for decimation, cumulative distances as a
  proper JSONArray, and a real `t` in `projectToRoute` (the placeholder returned 0).
- `BridgeServer`: rewritten to remove private-field access (`navSeq` →
  `state.nextSeq()`), nullable query handling, and helper overload issues.

**If compile still fails**: read the `error:` lines, fix, re-sync only the
changed `.kt` files into `%TEMP%\wristnav-build\android\app\src\main\java\...`,
and rebuild. Do not mark Android done until `assembleDebug` produces an APK.

Once green, copy the APK to `artifacts/wrist-navigator-debug.apk` (git-ignored)
and update `PLAN.md` (P2 tasks) + `README.md` + `ROADMAP.md`.

---

## 4. Remaining work (priority order)

1. **Finish Android build** (§3) → APK.
2. **Run Android JVM tests**: `.\gradlew.bat :app:testDebugUnitTest --no-daemon`.
   Existing suites: `BridgeStateTest`, `BridgeServerHttpTest` (may need updating
   for the new `BridgeServer(context, state)` constructor and new endpoints).
3. **Real-device round trip** (needs hardware): install APK, open bridge, run
   watch package, tap Test bridge → then Navigation. Record the HTTP-vs-HTTPS
   loopback result in `documentation/TECHNICAL_FEASIBILITY.md`.
4. **Watch on-device check**: measure CANVAS fps/memory for the new map page
   (the spike page already reports fps). Navigation needs screen-on
   (`setPageBrightTime` is set to 10 min).
5. **Live phone GPS**: `MainActivity` currently requests the permission but does
   not yet stream `FusedLocationProviderClient` fixes into `state.setLocation()`.
   Add a foreground location loop that POSTs to `/v1/location` or updates state
   directly every 1–5 s.
6. **Then**: settings, saved places/history (Room), offline phase per `PLAN.md`.
7. **Git**: commit small changes per task. Remote is configured
   (`origin` = https://github.com/AJKRLAB/Wrist-navigateur-.git) but nothing has
   been pushed yet.

---

## 5. Feature honesty table (use these labels)

| Feature | Status |
|---|---|
| Real OSM streets in bundle (Node pipeline) | Implemented, verified in Node |
| Real OSRM route + steps (Node pipeline) | Implemented, verified in Node |
| Nav panel math (next step, remaining dist) | Implemented, unit-tested |
| Watch CANVAS map page (streets/route/location/panel) | Implemented, builds; device perf NOT TESTED |
| Side-service `bundle` fetch | Implemented, builds; device round trip NOT TESTED |
| Android UI (search, route card, start) | Partially implemented; build in progress |
| Android bridge endpoints (bundle/location/destination) | Partially implemented; build in progress |
| Live phone GPS streaming | Not implemented (permission only) |
| Watch GPS source | Not implemented (experimental, foreground only) |
| Offline maps / offline routing | Not supported yet (Phase 5) |
| Rerouting, turn-by-turn on watch | Next turn panel only; rerouting not implemented |

---

## 6. Key constraints / gotchas

- **PowerShell**: npm/npx/zeus are blocked by execution policy → use
  `cmd /c "..."`. Gradle needs `JAVA_HOME` set.
- **`local.properties`**: write UTF-8 without trailing whitespace, or Gradle fails.
- **Locked `android/app/build`**: never fight it; build in `%TEMP%\wristnav-build`.
- **Public services**: Nominatim and OSRM demo servers are rate-limited; set a
  descriptive User-Agent and keep requests low-volume (already done).
- **OSM map API** rejects dense bboxes (>50k nodes): fetch only a small window
  (span 0.004°) around the location, not the whole route.
- **No real watch/phone in this environment** → anything performance, GPS,
  battery or BLE-related stays `NOT TESTED` until run on hardware.
- **Morocco-only**: geocoding is filtered to Morocco and destinations outside
  `MOROCCO_BBOX` are rejected.
