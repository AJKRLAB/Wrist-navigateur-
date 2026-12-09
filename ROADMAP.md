# Roadmap

Phases and task IDs are defined in [`PLAN.md`](PLAN.md). This is the one-page view.

| Phase | Outcome | Gate | Status |
|---|---|---|---|
| **P1 — Research & spikes** | Bridge proven, watch rendering measured, protocol frozen | P1-03 + P1-05 pass or fallback chosen | **In progress** — code for both spikes exists; real-device tests pending |
| **P2 — Android MVP** | Search → route → interactive map → send to watch | Builds + route sent | **Partially implemented** — current source builds, real-data route/bridge exist, no live GPS or interactive map |
| **P3 — Watch MVP** | Real route, route line, next turn, remaining distance | Installed on real watch | **Partially implemented** — CANVAS bundle page and side-service bundle method build; device test pending |
| **P4 — Live navigation** | Continuous updates, off-route, online reroute, recovery | 30-min walk test | Not started |
| **P5 — Offline** | Saved route follow, cached streets, offline routing decision | Airplane-mode test | Not started |
| **P6 — Optimization & release** | Battery/perf budgets, docs, signed builds, done audit | CI + final report | Not started |

## Phase 1 close-out checklist

- [x] Repo audit and feasibility research
- [x] Protocol v1 + schemas + Node tests (31 pass across geo/protocol/map/bridge)
- [x] Android loopback bridge + JVM HTTP tests
- [x] Watch side service + bridge status page
- [x] CANVAS render benchmark page
- [x] Toolchain pinned and documented
- [x] Android build/test on this machine (13 JVM tests + current-source debug APK)
- [x] Watch package build on this machine (ZAB produced)
- [ ] Real-watch loopback test (HTTP vs HTTPS result)
- [ ] Real-watch canvas fps/memory 5-minute run
- [ ] Watch storage / ZML payload / battery measurements
- [ ] Docker backend smoke test
- [ ] Architecture decision record accepted (`P1-10`; draft exists, waits on device spikes)
- [ ] CI green on a remote (`P1-11`; workflow written, no remote run yet)
