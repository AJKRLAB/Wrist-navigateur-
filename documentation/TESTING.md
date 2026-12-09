# Testing

Status: **Phase 1.** Protocol tests, the watch build, the Android JVM tests, and
the debug APK are verified on this machine. Everything that needs a phone, a
watch, or Docker is **NOT TESTED** and says so in the tables below.

The rule for this project: a task is `DONE` only when it builds, works, and is
verified. Emulator output is not proof of watch behavior.

## 1. Automated tests that run today

| Suite | Command | Expected | Status |
|---|---|---|---|
| Protocol + geo | `node --test shared/geo/test/geo.test.mjs shared/protocol/test/protocol.test.mjs` | 17 pass, 0 fail | **PASS** |
| Config files | `python scripts/check-config.py` | `Config check OK` | **PASS** (requires PyYAML) |
| Android unit + HTTP | `android\gradlew.bat :app:testDebugUnitTest` | 9 tests pass (`BridgeStateTest` 4, `BridgeServerHttpTest` 5) | **PASS** |
| Watch build | `cd watch; npx zeus build` | `.zab` in `watch/dist/` | **PASS** |
| Android APK | `android\gradlew.bat :app:assembleDebug` | `app-debug.apk` | **PASS** |
| CI | GitHub Actions `ci.yml` | all four jobs green | **NOT TESTED** (no remote yet) |

The Android HTTP test starts NanoHTTPD on an ephemeral loopback port and calls
`/v1/ping`, `/v1/state`, `/v1/route/{id}`, an unknown route, and a malformed
`since`. It does not need an emulator.

## 2. Manual device tests (Phase 1 gate)

These are the tests that decide whether the architecture is viable. Record the
result in `PLAN.md` and `TECHNICAL_FEASIBILITY.md`; do not mark them passed
without the real watch.

### T1 — Loopback bridge (P1-03)

Setup:

1. Install the debug APK on the paired Android phone.
2. Enable Zepp App developer mode (Profile → Settings → About → tap the Zepp
   icon 7 times).
3. Install/preview the watch package and open **Wrist Navigator**.
4. Keep the Android bridge screen open.

Steps: tap **Test bridge** on the watch.

| Observation | Pass | Fail |
|---|---|---|
| Watch shows green "Phone bridge online" | ✓ | |
| Protocol version is 1 | ✓ | |
| Android screen request count increases | ✓ | |
| Time to response (record ms) | < 2 s | |
| Behaviour with Android app backgrounded | record | |
| Behaviour with Zepp app backgrounded | record | |
| `http://127.0.0.1` cleartext allowed? | record | |

If it fails, capture the side-service error from the Zepp developer log screen.
The documented fallbacks are an HTTPS relay or the BLE GATT spike (P1-04).

### T2 — Canvas rendering (P1-05)

Open **Render test** on the watch and leave it running 5 minutes.

| Metric | Target | Actual |
|---|---|---|
| Average frame time | ≤ 100 ms (≥ 10 fps) | |
| Max draw time | recorded | |
| Memory / crash | stable for 5 min | |
| Display / thermal behavior | no dimming or exit | |

The watch reports its own numbers; copy them exactly. Do not estimate.

### T3 — Watch limits (P1-06)

| Measurement | Method | Actual |
|---|---|---|
| Local storage quota | write files until failure; record bytes | |
| Max drawImage image size | bisect a generated PNG | |
| ZML payload ceiling | send increasing `route_chunk` sizes; record first failure | |
| Screen-on battery drain | 30-min navigation-like run; battery % before/after | |
| Side-service lifetime | leave navigation running, screen on; record disconnects | |

`getDataDiskInfo` needs API 5.0 and is unavailable on API_LEVEL 4.2, so storage
quota must be measured empirically.

### T4 — 30-minute walk (Phase 4 gate, later)

Not a Phase 1 task. Listed so the definition of "live navigation" is explicit:
continuous phone GPS updates, off-route detection, reroute, reconnection after
screen-off/app switch, and a battery measurement.

## 3. Backend smoke tests (needs Docker)

Not run yet — Docker is not installed on the development machine.

```powershell
cd backend
.\scripts\prepare-osrm.ps1
docker compose up -d osrm-foot osrm-bike osrm-car photon
curl.exe "http://localhost:5001/route/v1/foot/1.5218,42.5078;1.5330,42.5100?overview=full&steps=true"
curl.exe "http://localhost:2322/api?q=Andorra%20la%20Vella&limit=3"
docker compose --profile tools run --rm tiles-import
docker compose up -d tiles
curl.exe -I "http://localhost:8080/tile/14/8039/6021.png"
```

Record status codes and response sizes. A 200 with an error body is a failure.

## 4. Traceability

| Requirement | Test |
|---|---|
| Envelope validity, chunking | Protocol suite |
| Stale location rules | Protocol suite (`stale and inaccurate locations are not live`) |
| Off-route detection | Geo suite |
| Loopback endpoints | `BridgeServerHttpTest` |
| Watch screen stays on | T2/T3 |
| No watch route calculation | Code review: no routing code under `watch/` |
| OSM attribution | UI review in Phase 2/3 |
| No public tile bulk download | Code review of tile source config |
