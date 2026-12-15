# P1 — Data model v2 + migration (plan, awaiting Chen's approval)

Architect: Opus subagent, 2026-12-15, read-only. Gated by the conductor: the key claims below (brucella `set` without merge, button-id collision, client-supplied `showdate`, id parsing in `getallshows`) were re-checked in the code.

## Why
Today a show's Firestore id is `"<name> - <DD.MM.YYYY>"`. Every reader rebuilds or splits that string, so:
- renaming a show copies all its dogs and deletes the old doc (a data-loss path);
- names can't contain `" - "` or `/`;
- two shows with the same name collide on the manager page (button ids use the name);
- the visitor check trusts a `showdate` sent by the browser.

P2 (gate) adds `shows/{id}/entries` and `gates/{gateId}` that need a stable show id.

## Recommended approach: B — backfill in place
- Every show doc gets fields `name` (trimmed, ≤100 chars) and `date` (`YYYY-MM-DD`), plus `desc` (`""` if missing).
- Existing ids stay as **opaque** ids; new shows get autoIds. No code builds or parses an id any more.
- Dogs stay at `shows/{id}/dogs/{chip}` and are never copied or moved.
- Rename = `update({name, date, desc})` on the same doc.
- Uniqueness of name+date: a `where("name","==").where("date","==")` query before create/update.
  `shortcut: two concurrent creates can both pass; one manager today, move to a transaction on a showKeys doc if there are several.`

Alternative A (move every show to a new autoId doc, as the plan text first said): uniform ids, but it keeps a copy-1000-dogs-then-delete path and a window where deployed code reads the wrong model. About +60 LOC.

## API
- `getallshows` → `{id, name, date, desc}` (additive).
- Requests carry the id: `addDogToShow.Show`, `visitordata.show`, `updateshow.oldshow.id`, `deleteshow.id`. `createshow` returns `id`.
- `visitordata` ignores the client's `showdate`; the server reads the date from the show doc.
- An unknown/invalid id (empty, contains `/`, not found) → `{status: 410, message: "התערוכה לא נמצאה, בחר תערוכה מחדש"}` and **nothing is written** (today `brucellafiresotre` writes under any string).

## Migration — `scripts/migrate-shows-v2.js`
- Requires `--dry-run` or `--apply`; no flag prints usage.
- Plan (read-only): already-migrated = has string `name` and `date` (the fields are the idempotency marker). Others: split the id at the **last** `" - "`, strict `DD.MM.YYYY` → ISO. Unparseable ids and duplicate name+date are **blocking**. Orphans (via `findOrphanDogs`) are reported, never touched.
- Dry-run report: project_id, totals, `id → {name, date}`, dogs per show, blocking lists, orphans, count of non-JSON values. No dog data printed.
- Apply: backup every show (with subcollections, orphans included) to `backups/shows-<ts>.json` (gitignored, stays local) → verify the file → re-plan, refuse on any blocking → `batch.update(ref, {name, date})` in chunks of 500 → re-plan, assert 0 left.
- Dies halfway → re-run `--apply` finishes the rest. Rollback: old code ignores the extra fields, so redeploying the old commit is enough.
- **Chen runs it locally** with a key he creates and revokes afterwards. We never see the key and never run against production; Chen pastes only the dry-run report.

## Cutover order
1. Chen runs `node scripts/find-orphan-dogs.js` (read-only), shares the count.
2. Merge PR-1 (script + tests). Chen runs `--dry-run`; we review the report together.
3. Freeze manager edits. Chen runs `--apply`.
4. Merge PR-2 (model switch).
5. Test PR-2's preview only after step 3 (it shares production Firestore; delete test shows).
6. Chen re-runs `--dry-run` → expects "to migrate: 0". Unfreeze.
7. Production smoke: list, create, upload a certificate, rename (dog still there), delete; delete the stuck test show by id; find-orphan-dogs again.

## Code changes (PR-2)
- `manger.js`: `getShow(id)` (validates the id at the trust boundary), single-write `createShow`, `getallshows` returns ids, `deleteShow(id)`, `updateshow(id, fields)` = one `update` (deletes the copy/verify/recursiveDelete block, ~−45 LOC). Name ban on `" - "`/`/` removed.
- `dogs.js`: 410 for an unknown show. `visitor.js`: `getShow` first, 410 before OCR; date from the doc.
- `fixdate.js`: `fixdatetodot` → `toIsoDate`. `hisunvalid.js`: show date parsed as `YYYY-MM-DD`.
- Routes: visitordata drops `showdate`; updateshow/deleteshow pass the id.
- Pages: `getshows.js` option value = id (display `name - DD.MM.YYYY`); `newvisitor.js` drops `extractDate`, handles 410; `dogdetails.js` 410 clears the stored show; `manager-page.js` button ids use `show.id`, date prefill direct.

## Tests (data-loss path → fuller)
Fake Firestore moves to `src/test-utils/fakeFirestore.js` (+ autoId, `where`, `batch.update`, `listCollections`).
- Migration: dry-run with 1 show + 1000 dogs changes nothing; apply sets fields, keeps id/desc/dogs deep-equal, writes the backup; second apply = 0 writes; partial failure on 600 shows → re-run completes; `" - "` inside a name; unparseable/duplicate block with zero writes; orphans untouched; autoId docs counted as done; failed backup → zero writes; no flag → usage.
- Controllers: create (autoId, trimmed, ISO, duplicate refused, `" - "` now allowed), list, rename with 1000 dogs = 1 write and dogs unchanged, unknown/invalid id → 400 with no Firestore call, delete by id.
- Visitor: unknown show → 410 with no OCR; a fake client `showdate` is ignored. Dogs: unknown show → 410.
- Page scripts: manual on the preview (parity checklist).

## Risks
Cached old JS / stale vet `localStorage` → 410, nothing written. Apply–deploy window → freeze + the step-6 re-check. Preview shares production Firestore → test after the migration. Uniqueness query might need an index → the preview shows it (the error has a create-index link). Backup may hold owner data → local, gitignored, never pasted. Wrong project → the report header shows project_id.

## Size
PR-1 ≈ 300 LOC (half tests). PR-2 ≈ 9 code files + 5 test files, ≈ +500/−130 LOC total, half tests.

## Decisions for Chen
1. B (recommended) or A?
2. Date format: ISO `YYYY-MM-DD` (recommended) or keep `DD.MM.YYYY`?
3. Stuck test show: delete after PR-2 from the manager page (recommended; doubles as a live test) or now in the console?
4. Fix `brucellafiresotre` to `set(..., {merge: true})` so a re-upload doesn't wipe the Ministry fields on the dog? (recommended, 1 line)

## Not verified
Production data (dog counts, orphans, field types); the no-index claim for the equality query; Vercel cache headers for `public/`; whether the Ministry payload holds personal data.
