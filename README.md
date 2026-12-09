# Wrist Navigator

Phone-guided navigation for the **Amazfit Active 2 Premium** (Zepp OS 5 / API_LEVEL 4.2):
an Android companion app, a native Zepp OS Mini Program, and a phone↔watch link that
carries route, location and turn-by-turn state.

> Status: **Buildable Morocco-only MVP source, real-device validation pending.**
> Android and watch packages build from the current source, but no phone/watch
> integration, continuous GPS, or real-device rendering is claimed.

## What exists now

| Piece | State |
|---|---|
| Protocol v1 (envelope, route chunks, freshness, error codes) | **Implemented**, 31 Node tests pass across protocol/geo/map/bridge |
| Real-data bundle pipeline (`shared/map`, `services/mapdata`: Nominatim-MA → OSRM → OSM streets → nav panel) | **Implemented**, live Marrakech → Koutoubia smoke verified |
| Android bridge server (`127.0.0.1:8765`, `/v1/ping`, `/v1/state`, `/v1/route/{id}`, `/v1/bundle`, `POST /v1/location`, `POST /v1/destination`) | **Partially implemented**; 13 JVM tests pass + current-source debug APK assembled |
| Watch side service (ZML, fetch loopback, ping/state/route/bundle) | **Implemented**, builds; real-device run pending |
| Watch map page (CANVAS streets + blue route + live location + next-turn panel) | **Implemented**, builds; device fps/memory NOT TESTED |
| CANVAS render benchmark (300 streets, live fps/draw time) | **Implemented**, builds; real-device measurement pending |
| Android navigation UI (search, route card, start) | **Partially implemented**; fixed Marrakech fallback, no continuous GPS stream |
| Backend dev stack (OSRM, Photon, raster tiles) | **Experimental**, compose written; Docker absent, untested |

Scope note: this MVP is **Morocco-only** (geocoding restricted with
`countrycodes=ma`); the default start location is Marrakech medina.

Nothing is called "working" until it runs on the real watch. The bridge and canvas
spikes remain the device-validation gate.

## Documents

| File | Purpose |
|---|---|
| [`PLAN.md`](PLAN.md) | Living implementation plan, task IDs, statuses, gates |
| [`ROADMAP.md`](ROADMAP.md) | One-page phase view |
| [`documentation/ARCHITECTURE.md`](documentation/ARCHITECTURE.md) | Draft ADR: bridge, map tiers, routing, module boundaries |
| [`documentation/TECHNICAL_FEASIBILITY.md`](documentation/TECHNICAL_FEASIBILITY.md) | Verified vs unverified capabilities, architecture, risks |
| [`documentation/DEVELOPMENT.md`](documentation/DEVELOPMENT.md) | Pinned toolchain, build/run/install commands |
| [`documentation/COMMUNICATION_PROTOCOL.md`](documentation/COMMUNICATION_PROTOCOL.md) | Bridge protocol v1 and HTTP endpoints |
| [`documentation/TESTING.md`](documentation/TESTING.md) | Automated suites and the manual device-test checklist |
| [`documentation/THIRD_PARTY.md`](documentation/THIRD_PARTY.md) | Dependency/data licenses and OSM attribution |
| [`android/README.md`](android/README.md) | Android bridge spike and tests |
| [`watch/README.md`](watch/README.md) | Watch pages, build, developer-mode install |
| [`backend/README.md`](backend/README.md) | Self-hosted Andorra dev stack |
| [`shared/README.md`](shared/README.md) | Protocol/geo helpers and fixtures |
| [`PLAN_FIRST_PROMPT.md`](PLAN_FIRST_PROMPT.md) | Agent workflow prompt (plan first, then execute) |

## Key feasibility findings (short version)

- The official phone link is **Android app ↔ Side Service (JS in the Zepp app) ↔ watch**.
  There is **no official API** for a native Android app to talk to a Mini Program directly.
- The watch **cannot run GPS in the background** (`App Service` forbids high-power sensors),
  and the system exits the app 10 s after the screen turns off. Navigation must keep the
  watch screen on, and the phone should be the primary GPS source.
- The watch has **no native map component**; a map must be rendered with `CANVAS`
  (vector streets) or converted raster tiles. This is a measured spike, not an assumption.
- Public OSM tile servers forbid bulk/offline downloads; offline maps need a self-hosted
  or explicitly authorized tile source. Public Nominatim is only for low-volume manual search.

## Repository layout

```
android/        Android app (Kotlin + Compose; Phase 1 bridge spike)
watch/          Zepp OS Mini Program (Zeus CLI, API 4.2, target Active 2)
shared/         Protocol schemas, geo helpers, shared tests
backend/        Optional self-hosted dev stack (OSRM, tiles, Photon)
documentation/  Feasibility, development, protocol, architecture, testing
assets/         Icons and future screenshots
```

## Quick verification

```powershell
# All reference tests
node --test shared/geo/test/geo.test.mjs shared/protocol/test/protocol.test.mjs shared/map/test/mapbuild.test.mjs services/mapdata/test/bridge.test.mjs

# Marrakech real-data smoke test
node services/mapdata/realcheck.mjs

# Watch package
cd watch; npm install; npx zeus build

# Android (after JDK 17 + SDK 35, see documentation/DEVELOPMENT.md)
cd android; .\gradlew.bat :app:testDebugUnitTest; .\gradlew.bat :app:assembleDebug
```

## Next gate

`P1-03` loopback bridge spike and `P1-05` watch render spike must pass on the real
watch — see `PLAN.md` §1. If loopback fails, the documented fallbacks are an HTTPS
relay or the experimental BLE GATT path.
