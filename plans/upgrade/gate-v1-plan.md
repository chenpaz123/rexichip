# RexiChip upgrade — plan v1 (gate first)

- **Date:** 2026-12-10
- **Status:** NOT STARTED — awaiting Chen's review and approval
- **Repo:** chenpaz123/rexichip (forked from dogsearch, without the key in its history)

## Overview (what and why)
Goal: **a full demo of a simulated show** (~1000 dogs, from upload to gate), as a portfolio project ready for a future pilot. There's no customer today.
Order: **gate and vet first** (that's the bottleneck at 1000 dogs), on a gradual move to **Next.js + TypeScript**, with a **Hebrew/English toggle**.

## Decisions taken (from the guiding questions)
| Topic | Decision |
|---|---|
| Goal | Pilot plus portfolio; success = a recorded demo of a simulated show |
| Customer | None right now |
| Scale | Up to ~1000 dogs per show |
| Frontend | Gradual move to Next.js + TS (page by page) |
| Language | Hebrew/English toggle (RTL/LTR) |
| First increment | Gate and vet |
| Gate | Green/red with a reason, entry record, manual vet override, live queue screen |
| Internet | Assume yes in v1 (offline later) |
| Ministry data | Both: fake dogs plus a fake server for scale, plus a few real dogs (with consent) |
| Vet identification | Keep the licence check (data.gov.il) |
| Hardware | Pi exists, not checked lately |

## Problem decomposition (Phase 1)
**The problem in one sentence:** at a show with up to 1000 dogs, the check at the entrance has to take seconds per dog, be reliable and be recorded. Today it's a manual flow across several pages, with a single scan channel and no entry log.

**5 Whys (why is the gate slow and fragile?):** every dog needs 2 checks (rabies from the Ministry, brucellosis from what was uploaded) → done in the browser after each scan → no preparation ahead of time and no record → the data model has no "entry" or "gate" concept → it was built as a demo of a single scan.

**Sub-problem tree:**
1. **Scan channel**: the Pi writes to a single global `chip/` path in RTDB. Two gates, or two shows on the same day, overwrite each other. *(verified in code: `Raspberry Pi File.py:151`, `dogdetails.js:83`)*
2. **Entry decision**: rabies (Ministry) + brucellosis (Firestore) → green/red with a reason.
3. **Logging and control**: an entry record, manual override with a note, a live queue/status screen.
4. **Data model**: today a show's ID = `"name - date"` and there's no concept of an entry. *(PR #30 prevents data loss but doesn't fix the model)*
5. **Integrations**: the Ministry API (called from the browser today), the data.gov.il licence registry, and the Pi.
6. **Frontend**: plain HTML + Bootstrap, mixed languages, no i18n.
7. **Simulation and demo**: test data for 1000 dogs, a fake Ministry server, a throughput measurement, a video.

**Assumptions not yet verified (marked ✗):**
- ✗ The Ministry API allows hundreds of queries in a short time (rate limit unknown).
- ✗ The data.gov.il licence registry is still available in the same format.
- ✗ The Pi and its reader work (Chen will check).
- ✓ Email/password login on Vercel works without authorized domains (tested on production).

## Options and choice (Develop)
- **Frontend architecture:** (a) Next.js alongside Express in two projects; (b) **Next.js in the same repo, gradually taking over Express routes using the existing controllers** (strangler); (c) a full rewrite.
  → **Recommendation: (b).** The controllers are already separate from the routers (plain functions), so a Next route handler can call them as-is. One Vercel project, and the old pages in `public/` keep running until they're replaced.
- **Data model:** `shows/{autoId}` with `name`, `date`, `desc` fields; `shows/{id}/dogs/{chip}` stays; adds `shows/{id}/entries/{autoId}` and `gates/{gateId}` with a scan channel per gate.

## Phases (each one closes and is verifiable on its own)

### P0: Foundation: Next.js + TS + i18n alongside what exists. Status: NOT STARTED
- [ ] Next.js (App Router) + TS in the repo; the existing controllers called from route handlers
- [ ] he/en i18n with `dir` rtl/ltr; a shared layout
- [ ] The old pages in `public/` keep working unchanged
- [ ] CI: build + lint + typecheck + jest
**Verification:** `npm run build && npm test` pass; on a Vercel preview, all 4 existing flows (show list, upload, vet, manager) behave exactly as in production; a he↔en toggle on a sample page.

### P1: Data model v2 + migration. Status: NOT STARTED
- [ ] `shows/{autoId}` + name/date fields; the controllers move over to it
- [ ] A migration script with `--dry-run` that's idempotent, and a backup before it
- [ ] `find-orphan-dogs` run first
**Verification:** migration tests on an in-memory Firestore or emulator (show + 1000 dogs, a second run changes nothing); dry-run on production prints a report without writing; renaming a show = changing a field.

### P2: Gate v1. Status: NOT STARTED
- [ ] Vet login (licence check) → choose show and gate
- [ ] A scan channel per gate in RTDB (`gates/{gateId}/scan`); an update to the Pi script
- [ ] A decision screen: large green/red with a reason (rabies expired / brucellosis missing / chip not registered)
- [ ] Record an entry + manual override with a mandatory note
**Verification:** unit tests for the decision logic (all combinations + edges: missing dates, a 1-year boundary); a simulated scan → correct screen within ≤2s on a preview; two parallel gates don't interfere with each other.

### P3: Simulation for 1000 dogs + fake Ministry server. Status: NOT STARTED
- [ ] A fake Ministry server (mock mode via an environment variable); 1000 made-up dogs, with no real people's data
- [ ] A script that simulates scans at the gate's pace
**Verification:** measure p50/p95 per dog; no errors over 1000 scans; real Ministry mode works on a few real dogs (with consent).

### P4: Live queue screen + organizer dashboard. Status: NOT STARTED
- [ ] A screen: entered / waiting / refused, live
**Verification:** a scan in P3 updates the screen within ≤2s; the counts match the entry records.

### P5: Hardware check (Chen) + real dogs. Status: NOT STARTED
**Verification:** a real chip read with the Pi → the right gate's screen.

### P6: Visitor experience on Next.js + owner status page. Status: NOT STARTED
### P7: Demo: video, README, portfolio page. Status: NOT STARTED

## Cross-cutting checks (Phase 2 of the method)
- **Product:** user stories for each phase start from the gate (vet), then organizer, then owner.
- **Data:** v1 is descriptive (entry counts); later diagnostic (where they get stuck, why refused).
- **Adoption (7P):** no customer yet. The demo is the "Promotion"; a club is the "Place" in the future.
- **Agile:** after each phase, a preview and a short demo to Chen before moving on.
- **Security:** the vet's licence check isn't strong authentication (anyone who knows a licence number can get in). It's open for a later decision. The service key leaked in the original's history needs revoking (outside this repo).

## Open questions for Chen
1. Vet identification: is the licence check alone enough, given that it isn't strong authentication?
2. Is the 1-year brucellosis validity rule correct and fixed? Are there other requirements at the gate?
3. Should the old pages stay until they're replaced, or should P0 also move the home page?
