# Wrist Navigator — Implementation Plan

Living document. Update task status here after every work item; this file is the
single source of truth across sessions and models.

- Spec: `Wrist_Navigator_Complete_Prompt.pdf`
- Feasibility: `documentation/TECHNICAL_FEASIBILITY.md`
- Repo: `https://github.com/AJKRLAB/Wrist-navigateur-` (remote not configured in the
  local clone yet; local clone has no commits)
- Status legend: `TODO` · `IN PROGRESS` · `DONE` · `BLOCKED` · `NOT TESTED`
- Labels: `Implemented` · `Partially implemented` · `Experimental` · `Not supported` ·
  `Not tested`
- Rule: a task is `DONE` only when it builds, its main behavior works, and it has
  been verified (tests or real-device evidence). UI-only is never done.

---

## 0. Scope of the first working MVP (approved target)

A real, usable loop — not a mockup:

1. Android app: search a destination (OSM geocoder), show an interactive MapLibre map,
   calculate a walking/cycling route (OSRM), preview distance/time/steps.
2. Start navigation: foreground GPS, next instruction, remaining distance/ETA.
3. Route is sent to the watch through the verified bridge; the watch shows the route
   line + next-turn panel + remaining distance and updates live.
4. Off-route detection and online reroute on the phone; watch receives the update.
5. Watch works with phone GPS as the primary source; watch GPS is experimental.

Explicitly **not** promised for the MVP: offline watch map tiles, offline rerouting,
watch-side route calculation, voice guidance on the watch, direct native BLE.

---

## 1. Phase 1 — Research, spikes, architecture

Goal: retire the risks that could invalidate the whole design before writing the app.

| ID | Task | Acceptance criteria | Verification | Depends | Status |
|---|---|---|---|---|---|
| P1-01 | Repo/tooling audit | Empty repo understood; missing remote/identity documented; `.kilo` left untouched | `git status`, `git log` | — | **DONE** |
| P1-02 | Official capability research | `documentation/TECHNICAL_FEASIBILITY.md` with verified vs unverified, citations | Doc review | P1-01 | **DONE** (draft) |
| P1-03 | **Bridge spike A — side-service loopback** | Minimal side service fetches `http://127.0.0.1:<port>/v1/ping` from a phone-hosted server on the real watch/Zepp app; latency + failure modes recorded; HTTP vs HTTPS result recorded | Spike app + log table appended to feasibility doc | P1-02 | **IN PROGRESS** — Android server + side service built; JVM HTTP tests pass; real-device test pending |
| P1-04 | **Bridge spike B — BLE GATT fallback** | Watch `mst*` connects to an Android GATT server, exchanges a payload both ways; coexistence with the Zepp connection observed | Spike app + log | P1-02 | TODO — only if P1-03 fails |
| P1-05 | Watch render spike | CANVAS draws ~300 street segments + route at ≥10 fps; memory stable for 5 min; raster fallback measured | Spike page + measurements | P1-02 | **IN PROGRESS** — `watch/page/spike/spike.page.js` builds; real-device fps/memory pending |
| P1-06 | Watch limits measurement | Storage quota, max image size, ZML payload ceiling, screen-on drain measured on device | Measurement table in feasibility doc | P1-03/05 | TODO — needs real watch |
| P1-07 | Toolchain bootstrap | Android SDK/JDK/Gradle and Zeus CLI versions pinned; watch Developer Mode + preview flow documented | `documentation/DEVELOPMENT.md` commands verified | P1-01 | **DONE** — Zeus build passes; Android 13 JVM tests + APK verified from a clean copy of the current source; `zeus preview` install remains part of P1-03 |
| P1-08 | Backend dev stack | Docker compose: OSRM foot/bike/car, tile server, Photon; sample region import script | `docker compose up` + curl route/search | P1-02 | **IN PROGRESS** — compose/scripts written; Docker absent, NOT TESTED |
| P1-09 | Protocol v1 + schemas | Versioned envelope, message types, chunking, error codes, JSON Schema; sample payloads | Schema validation tests | P1-02 | **DONE** — schema + helpers + 17 tests pass |
| P1-10 | Architecture decision record | ADR: selected bridge, map tier, routing, storage budgets; feasibility doc updated with spike results | `documentation/ARCHITECTURE.md` | P1-03…09 | **IN PROGRESS** — draft ADR written; accepted only after device spikes |
| P1-11 | CI skeleton | GitHub Actions: Android build + unit tests, watch package build; artifacts uploaded | Green CI run | P1-07 | **IN PROGRESS** — workflow written; no remote/green run yet |

**Gate to Phase 2:** P1-03 and P1-05 pass, or a documented fallback is chosen
(relay / BLE / Tier 0-only map). No app code before this gate.

**Spike artifacts already in the repo:**

- Bridge: `android/.../bridge/BridgeServer.kt`, `watch/app-side/index.js`,
  protocol v1 in `shared/protocol/`, JVM test `BridgeServerHttpTest`.
- Canvas: `watch/page/spike/spike.page.js` (300 streets, 10 Hz redraw, live
  fps/draw-time text).
- Backend: `backend/docker-compose.yml`, `backend/scripts/prepare-osrm.ps1`.
- Toolchain: `documentation/DEVELOPMENT.md`.

---

## 2. Phase 2 — Android MVP

| ID | Task | Acceptance criteria | Verification | Status |
|---|---|---|---|---|
| P2-01 | Android project skeleton | Kotlin + Compose, minSdk 26, modules `app/data/domain/maps/routing/offline/communication`, builds | `./gradlew :app:assembleDebug` | **IN PROGRESS** — app module builds; feature modules not created |
| P2-02 | Design system | Colors/typography/components matching the spec; app icon + splash | Screenshot review | TODO |
| P2-03 | Home screen | Logo, "Where do you want to go?", map preview, recents, saved, watch status, settings | Manual UI test | **IN PROGRESS** — Compose search/route card exists; no map preview, recents, saved, or watch status |
| P2-04 | Search | Place/address/coordinates; results with name, address, distance; save result; copy coords; policy-compliant geocoder client | Unit tests + live query | **IN PROGRESS** — Morocco-restricted Nominatim query exists; no result-selection UI |
| P2-05 | Map screen | MapLibre interactive map: zoom/pan, markers, route line, attribution, recenter, fit route, styles | Manual + UI test | TODO |
| P2-06 | Routing client | OSRM client: origin/destination/profile, geometry, distance, duration, steps, alternatives; typed errors/timeouts | Mock-server tests | **IN PROGRESS** — real OSRM foot route + protocol geometry/steps exist; alternatives and typed errors remain |
| P2-07 | Route planning UI | Route card, profiles (walk/cycle; drive only if engine profile enabled), alternatives, start button | Manual | **IN PROGRESS** — route card/start exists; profile selection and alternatives remain |
| P2-08 | Bridge server | Local HTTP server `127.0.0.1` + token guard, `/v1/ping`, `/v1/state`, `/v1/route/{id}`, delta cursor; lifecycle bound to FGS | Integration test from PC + spike | **IN PROGRESS** — endpoints incl. `/v1/bundle`, `POST /v1/location`, `POST /v1/destination` implemented; 13 JVM tests pass + 10.1 MB APK; token guard + FGS still TODO |
| P2-09 | Watch pairing/status | Watch connection state, "Send to watch", retry, error explanations | Manual with watch | TODO |
| P2-10 | Settings | Units, map style, travel mode, voice (phone), rerouting toggle, offline manager, privacy, clear data | Manual + unit | TODO |
| P2-11 | Saved places/history | Room storage, rename/delete/clear, recents limit | Unit tests | TODO |
| P2-12 | Phase close-out | README/ROADMAP updated; tests pass; known limitations listed; commit | CI green | TODO |

**Android MVP done when:** search → route → interactive map works offline-independent
of the watch, and the route can be sent over the selected bridge.

---

## 3. Phase 3 — Watch MVP

| ID | Task | Acceptance criteria | Verification | Status |
|---|---|---|---|---|
| P3-01 | Zeus project skeleton | `watch/` app builds for Active 2 (API 4.2), target `active-2` using base source 8913159; `designWidth` 466 | `zeus build` + preview | **IN PROGRESS** — ZAB builds; preview/install pending |
| P3-02 | Watch visual identity | Icon, colors, text sizes, keys mapping (2 keys); screen safe area | Preview screenshots | TODO |
| P3-03 | App shell | Pages: Main, Navigation, Status/Errors; navigation works with keys/touch | Manual | TODO |
| P3-04 | Side service + ZML | Side service registers, handshake initiated by watch, request/call with timeout, reconnect | Spike/gate P1-03 reused | **IN PROGRESS** — `bundle` method added; device round trip pending |
| P3-05 | Main screen | Logo, watch-phone status, navigation status, open/sync actions | Manual | TODO |
| P3-06 | Route receive/storage | Full route (geometry + steps) received in chunks, validated, persisted in `/data`, survives restart | Reboot test | TODO |
| P3-07 | Watch map — Tier 0 | Route line, current position, destination marker, heading arrow; recenter/follow | Manual on device | **IN PROGRESS** — CANVAS map page implemented (streets, blue route, destination, live location, next-turn panel, follow toggle); builds; fetches once plus manual Refresh, automatic polling absent, device fps/memory NOT TESTED |
| P3-08 | Navigation panel | Next maneuver, distance to turn, remaining distance, ETA; large legible type | Manual | **IN PROGRESS** — CANVAS panel renders bundle nav fields; real-device legibility/updates pending |
| P3-09 | Location source | Phone location primary (accuracy/age shown); watch GPS toggle (experimental, foreground only) | Manual + logs | TODO |
| P3-10 | States/errors | All states from feasibility §4.4 visually distinct; stale data never shown as live | State matrix test | TODO |
| P3-11 | Phase close-out | Build succeeds, install on real watch, README/ROADMAP, limitations, commit | Device evidence | TODO |

**Watch MVP done when:** the watch opens, receives a real route, shows the route
line + next turn + remaining distance, and stays in sync during a short walk.

---

## 4. Phase 4 — Live navigation

| ID | Task | Acceptance criteria | Verification | Status |
|---|---|---|---|---|
| P4-01 | Foreground navigation service | Continuous GPS, notification, pause/stop, survives screen-off of phone | 30-min session | TODO |
| P4-02 | Progress engine | Snap-to-route, distance along route, next maneuver, remaining distance/ETA; unit tests with synthetic tracks | JVM tests | TODO |
| P4-03 | Watch live updates | Adaptive updates (1 s moving / 10 s idle), ordered, deduped, no UI jank | 30-min session | TODO |
| P4-04 | Off-route detection | Cross-track >40 m for 3 consecutive fixes (accuracy <30 m) triggers; GPS drift does not | Recorded track tests | TODO |
| P4-05 | Online reroute | New route from current location, phone map + watch updated, instructions replaced | Manual test | TODO |
| P4-06 | Connection recovery | Heartbeat, reconnect, resync after loss; watch keeps last valid route and says so | Airplane-mode + kill Zepp test | TODO |
| P4-07 | Haptics/notifications | Turn haptics on watch (where supported), phone TTS optional; mute honored | Manual | TODO |
| P4-08 | Integration tests | Scripted bridge simulation: duplicate/out-of-order/malformed messages rejected | CI tests | TODO |
| P4-09 | Phase close-out | README/ROADMAP, limitations, commit | CI green | TODO |

---

## 5. Phase 5 — Offline capabilities

| ID | Task | Acceptance criteria | Verification | Status |
|---|---|---|---|---|
| P5-01 | Saved routes on watch | Route starts on watch with phone absent; progress still computed from phone GPS? (No — phone absent = no live location; document exactly what works) | Airplane-mode test | TODO |
| P5-02 | Offline vector cache | Streets around route cached in `/data`; map still draws after internet loss; size budget enforced | Airplane-mode test | TODO |
| P5-03 | Raster tile fallback | Tile pack download/conversion pipeline spike; only if P1-05/Tier 1 fails | Measurements | TODO |
| P5-04 | Offline routing on phone | GraphHopper small-region spike on Android (memory/import time); BRouter fallback only if license approved | Benchmark + decision | TODO |
| P5-05 | Offline UX matrix | Feature table (display route, follow route, map, search, calculate, reroute) with working/partial/unavailable states | Manual review | TODO |
| P5-06 | Honesty pass | No feature marked offline until tested with network disabled; update labels | Audit | TODO |

---

## 6. Phase 6 — Optimization, testing, release

| ID | Task | Acceptance criteria | Verification | Status |
|---|---|---|---|---|
| P6-01 | Battery profiling | Watch screen-on drain, phone FGS drain, BLE update cost; thresholds documented | 10/30/60-min runs | TODO |
| P6-02 | Performance budgets | Watch frame time, memory, storage; phone cold start, route calc latency | Benchmarks | TODO |
| P6-03 | Reliability suite | Reconnect, duplicate, malformed, interrupted transfer, reboot mid-route | Automated + manual | TODO |
| P6-04 | Privacy/security review | No secrets, least permissions, local-only defaults, endpoint disclosure | Checklist | TODO |
| P6-05 | Documentation set | `ARCHITECTURE.md`, `COMMUNICATION_PROTOCOL.md`, `OFFLINE_DESIGN.md`, `TESTING.md`, `API_REFERENCE.md` | Review | TODO |
| P6-06 | Release builds | Signed APK/AAB, watch package, CI artifacts, versioning | CI + install | TODO |
| P6-07 | Definition-of-done audit | Every phase claim backed by evidence; remaining limitations explicit | Final report | TODO |

---

## 7. Dependencies and sequence

```
P1-03/P1-05 (gates)
   └─ P1-09 protocol ─┬─ P2-08 bridge ─┬─ P2-09 send
                      │                └─ P3-04 side service
P1-07 toolchain ─ P2-01 Android ─ P2-03…07 map/search/routing
                  P3-01 watch ─ P3-03 shell ─ P3-06 route ─ P3-07/08 display
P4 requires P2 + P3 done
P5 requires P4 stable
P6 requires P5 (or explicit deferral)
```

Critical path: **P1-03 (bridge) + P1-05 (watch render) → P3-06 route receive → P4-03 live updates.**

---

## 8. Immediate next actions

1. **Android continuous GPS:** implement a foreground navigation service with runtime permission/lifecycle handling, replace the fixed Marrakech fallback, and publish each valid phone fix to the bridge.
2. **P1-03 device test:** install the current Android APK and watch package; tap
   **Test bridge**; record loopback/cleartext result and side-service lifetime.
3. **P1-05 device test:** run **Render test** for 5 minutes; record fps, average
   and max draw time, and any crash/thermal behavior.
4. **P1-06:** measure storage quota, ZML chunk ceiling, and screen-on drain.
5. **P1-08:** install Docker, run the Andorra stack, and verify route/search/tile
   curl commands before Phase 2 map work.

---

## 9. Decisions requested before Phase 2

See `documentation/TECHNICAL_FEASIBILITY.md` §10 (hosting, bridge priority, offline
scope, test hardware, license constraints). Until answered, P1 tasks assume:
localhost bridge primary, BLE fallback spike, permissive licenses only for shipped code.

---

## 10. Changelog

| Date | Task | Change |
|---|---|---|
| 2026-12-09 | P1-01 | Repo audited: empty history, no remote, `.kilo` present, prompt file added |
| 2026-12-09 | P1-02 | Feasibility draft created from official Zepp OS docs + OSMF policies |
| 2026-12-09 | P1-07 | Node 22.23.2, Zeus 1.10.3, JDK 17.0.21.1, SDK 35 installed; `documentation/DEVELOPMENT.md` written |
| 2026-12-09 | P1-09 | Protocol v1 schema, JS helpers, sample route, 17 Node tests pass (byte-level UTF-8 chunking) |
| 2026-12-09 | P1-03 | Android NanoHTTPD bridge + watch side service/ZML; `BridgeServerHttpTest` covers all endpoints; real-device test pending |
| 2026-12-09 | P1-05 | CANVAS render spike page with 300 synthetic streets and live fps/draw metrics; builds, device test pending |
| 2026-12-09 | P1-08 | Andorra dev stack: OSRM foot/bike/car, Photon, raster tiles, prepare script; Docker absent, untested |
| 2026-12-09 | P1-07 | Android 13 JVM tests pass and current-source debug APK builds (clean copy, API 26/35); APK 10,115,584 bytes |
| 2026-12-09 | P2-08/P3-04/P3-07 | Real-data pipeline, Morocco-only scope, Android bridge endpoints + nav UI, watch CANVAS map page + side-service bundle; Node 31/31 tests, watch ZAB 107,004 bytes |
| 2026-12-09 | Real-data check | Marrakech `realcheck.mjs`: route 2748 m, 16 steps, 310 streets, 145 geometry points, nav panel computed |
