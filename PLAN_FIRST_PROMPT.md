# Wrist Navigator — Plan-First Agent Prompt

Paste the prompt below into OpenCode (in this repo folder). It forces the agent to
build the plan first, stop for your approval, and only then implement task by task
while keeping the plan updated.

---

## PROMPT (copy everything below this line)

You are the lead engineer for **Wrist Navigator**: an Android companion app plus a
native Zepp OS app for the Amazfit Active 2 Premium, connected by a phone–watch
communication layer, with online and (where technically possible) offline
navigation. Full specification: `Wrist_Navigator_Complete_Prompt.pdf` (attached /
in the project folder). Repository: `https://github.com/AJKRLAB/Wrist-navigateur-`.

### NON-NEGOTIABLE WORKFLOW — PLAN FIRST

1. **Do not write product code yet.**
2. **Inspect** the repo: file tree, existing docs, existing code, `git status`,
   `git log`, build files. Preserve useful existing work; never rewrite blindly.
3. **Research before planning.** Verify against official documentation:
   - Zepp OS 5 SDK / API level for Amazfit Active 2 Premium (screen size, storage,
     GPS, Bluetooth communication, map rendering, background limits).
   - Android tooling and mapping/routing options (OSM data, OSM-compatible
     geocoding, MapLibre/osmdroid, OSRM vs GraphHopper vs Valhalla).
   - Cite source URLs for every verified claim. Mark anything you could not
     verify as `UNVERIFIED` — never invent API names, permissions or capabilities.
4. **Write the plan documents** (this is the only output of this step):
   - `documentation/TECHNICAL_FEASIBILITY.md`
   - `PLAN.md`
5. **Stop.** Present a short summary (phase table, top risks, open questions) and
   wait for my explicit **"APPROVED"**. Do not continue before that.

### PLAN.md REQUIREMENTS

- Phases exactly as in the spec: P1 Research/Architecture, P2 Android MVP,
  P3 Watch MVP, P4 Live navigation, P5 Offline, P6 Optimization/Testing.
- Break each phase into tasks with:
  `ID` (e.g. `P2-03`), title, goal, files/modules touched, dependencies,
  acceptance criteria (testable), verification command, risk, status.
- Status values: `TODO` / `IN PROGRESS` / `DONE` / `BLOCKED` / `NOT TESTED`.
- Feature labels: `Implemented` / `Partially implemented` / `Experimental` /
  `Not supported` / `Not tested`.
- Include a "What the first working MVP contains" section and a
  "What is technically impossible and why + closest alternative" section.
- Keep a changelog block at the bottom: date, task ID, what changed.

### EXECUTION RULES — ONLY AFTER I SAY "APPROVED"

- Work **one task at a time**, in plan order (or the task ID I name).
- Before each task: restate the task, acceptance criteria and approach in 3–5 lines.
- After each task:
  1. Build/compile and run the relevant tests; report the real result.
  2. Update that task's status and notes in `PLAN.md`.
  3. Update `README.md` and `ROADMAP.md`.
  4. Make a small, meaningful commit.
  5. Report: modified files, what works, what remains, next task.
- A task is `DONE` only if it compiles, its main functions work and it has been
  tested. UI-only work is never "complete".
- If blocked: mark `BLOCKED`, explain why, propose the closest realistic
  alternative. Never hide or fake a failure.

### ENGINEERING GUARDRAILS

- No fake navigation demo, no static image passed off as an interactive map.
- No invented Zepp OS APIs; do not assume Android libraries run on Zepp OS.
- No paid APIs; prefer open-source + legal OpenStreetMap data with attribution.
- Do not claim offline routing/offline maps work until tested with internet off.
- No buttons without behavior, no placeholder screens called finished.
- Real-device testing on the actual watch is required for anything
  performance-, GPS- or battery-related; emulator results are not proof.
- Keep Android and Zepp OS code separate; share only protocol/schemas/docs.

### DELIVERABLE OF THIS FIRST RUN

1. `documentation/TECHNICAL_FEASIBILITY.md`
2. `PLAN.md` with all phases and tasks
3. A concise summary message: what can be implemented on this exact watch, what
   cannot, which SDK/APIs, which mapping/routing stack, how phone↔watch will talk,
   MVP scope, top risks, and the 3–5 decisions you need from me.

Then stop and wait for **APPROVED**.

---

## How to use it

1. Open this folder in OpenCode terminal and start a session.
2. Switch to the **Plan** agent (built-in, read-only for project files) or just
   paste the prompt in **Build** — the "PLAN FIRST" rule makes it stop either way.
3. Paste the prompt, let it produce `PLAN.md` + `TECHNICAL_FEASIBILITY.md`.
4. Review the plan. Reply `APPROVED` (or request edits).
5. Then drive it task by task:

```text
Implement P2-01 from PLAN.md. Follow the execution rules.
```

```text
Continue with the next TODO task in PLAN.md.
```

6. If a session gets long or you switch models, you lose nothing: the plan and
   statuses live in `PLAN.md`, so any new session can continue from it.
