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
| Frontend | **New build** of all pages in Next.js + TS (not keeping the old pages); the server logic (controllers) is reused |
| Language | Hebrew/English toggle (RTL/LTR) |
| First increment | Gate and vet |
| Gate | Green/red with a reason, entry record, manual vet override, live queue screen |
| Internet | Assume yes in v1 (offline later) |
| Ministry data | Both: fake dogs plus a fake server for scale, plus a few real dogs (with consent) |
| Vet identification | Licence number + **last name**, checked **on the server** with an exact match against the registry (data.gov.il); **no gate code in v1** (Chen, 2026-12-15); add it before real use |
| Brucellosis | Valid only if the test date is **no more than one year before the show day**, and not after it |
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
- ✓ The registry exposes `שם_פרטי`, `שם_משפחה`, `מספר_רשיון` (as used by `vet-login-script.js`).

**Findings in the existing code that the plan fixes:**
- The vet login searches the registry with `q=` (free text across every field). Typing any first name returns some vet and logs in as them. It also runs entirely in the browser, so it can be skipped (`vet-login-script.js:40`).
- `GetBrucellaValid` counts "a year" as 365 days. In a leap year, a test from exactly one year before the show is rejected (366 days). Fix: compare against `showDate − 1 year` (`hisunvalid.js`).

## Options and choice (Develop)
- **Frontend architecture (Chen's decision: build the pages from scratch):** a Next.js app in the same repo. The pages are written from scratch, and the server logic (the controllers in `src/controllers`, plain functions) is called from route handlers, so no logic is rewritten. One Vercel project. The old pages are deleted once the new flow reaches parity (a parity checklist per flow).
- **Vet identification:** the registry is public data, so licence number + last name proves knowledge, not identity. Inexpensive reinforcement: **a gate code the organizer creates for each show day** and hands to the vets in person. Three fields at the start of the day, no more.
- **Data model:** `shows/{autoId}` with `name`, `date`, `desc` fields; `shows/{id}/dogs/{chip}` stays; adds `shows/{id}/entries/{autoId}` and `gates/{gateId}` with a scan channel per gate.

## Phases (each one closes and is verifiable on its own)

### P0: Foundation: Next.js + TS + i18n, server logic reused. Status: DONE (PR #2, merged 2026-12-15; design in `p0-design.md`)
- [ ] Next.js (App Router) + TS in the repo; route handlers call the existing controllers (show list, visitor, manager, dogs)
- [ ] he/en i18n with `dir` rtl/ltr; a shared layout and design system (one visual language)
- [ ] A parity checklist for each existing flow (upload, vet, manager, show list); the old pages are deleted only once their flow passes it
- [ ] CI: build + lint + typecheck + jest
**Verification:** `npm run build && npm test` pass; the existing API tests (47) pass against the route handlers; on a Vercel preview, a he↔en toggle switches the text and direction.

### P1: Data model v2 + migration. Status: NOT STARTED
- [ ] `shows/{autoId}` + name/date fields; the controllers move over to it
- [ ] A migration script with `--dry-run` that's idempotent, and a backup before it
- [ ] `find-orphan-dogs` run first
**Verification:** migration tests on an in-memory Firestore or emulator (show + 1000 dogs, a second run changes nothing); dry-run on production prints a report without writing; renaming a show = changing a field.

### P2: Gate v1. Status: NOT STARTED
- [ ] Vet login **on the server**: licence number + last name, exact match against the registry (not `q=`); a session for the vet. `shortcut: no show-day gate code in v1 (Chen's call), so anyone who looks up a licence in the public registry can log in; add the code before a real show.`
- [ ] Brucellosis validity: test date ∈ [show day − 1 year, show day], with leap years handled
- [ ] A scan channel per gate in RTDB (`gates/{gateId}/scan`); an update to the Pi script
- [ ] A decision screen: large green/red with a reason (rabies expired / brucellosis missing / chip not registered)
- [ ] Record an entry + manual override with a mandatory note
**Verification:** unit tests for the decision logic (all combinations + edges: missing dates, exactly one year before including a leap year, a test date after the show day); vet login: wrong licence / wrong last name / a free name like "דוד" → refused; a simulated scan → correct screen within ≤2s on a preview; two parallel gates don't interfere with each other.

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
- **Security:** vet identification = licence + last name (public data); the show-day gate code is deferred until before real use. The leaked service key was rotated and old keys disabled (2026-12-10/15).

## Open questions for Chen
1. ~~Gate code from the organizer~~ — decided 2026-12-15: not in v1; add before real use.
