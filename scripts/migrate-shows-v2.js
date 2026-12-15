// P1 data migration: give every show document `name` and `date` (YYYY-MM-DD) fields, in place.
// Ids stay as they are (opaque from now on) and dogs are never copied or moved.
//   node scripts/migrate-shows-v2.js --dry-run   read-only report
//   node scripts/migrate-shows-v2.js --apply     backup to backups/, then write the two fields
// Run locally only (needs src/firebase/key.json or FIREBASE_SERVICE_ACCOUNT). Safe to re-run.
// shortcut: no restore script — the backup is JSON (Timestamps lose their type); write one only if ever needed.
const fs = require("fs");
const path = require("path");
const moment = require("moment");
const { findOrphanDogs } = require("./find-orphan-dogs");

const BATCH_LIMIT = 500; // Firestore's max writes per batch
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const USAGE = "Usage: node scripts/migrate-shows-v2.js --dry-run | --apply";

const parseMode = (argv) => (argv.length === 1 && ["--dry-run", "--apply"].includes(argv[0]) ? argv[0] : null);

// Anything that is not plain JSON data (Timestamp, GeoPoint, DocumentReference, Date, Buffer, NaN/Infinity)
// does not survive a JSON round trip, so the backup would not be lossless for it.
const countNonJson = (v) => {
  if (typeof v === "number") return Number.isFinite(v) ? 0 : 1;
  if (v === null || typeof v !== "object") return 0;
  const proto = Object.getPrototypeOf(v);
  if (proto !== Object.prototype && proto !== Array.prototype && proto !== null) return 1;
  return Object.values(v).reduce((n, x) => n + countNonJson(x), 0);
};

// Legacy id "<name> - <DD.MM.YYYY>": split at the LAST " - " so names may contain it.
const parseLegacyId = (id) => {
  const cut = id.lastIndexOf(" - ");
  if (cut < 0) return null;
  const name = id.slice(0, cut).trim();
  const date = moment(id.slice(cut + 3), "DD.MM.YYYY", true);
  return name && date.isValid() ? { name, date: date.format("YYYY-MM-DD") } : null;
};

// A doc and everything below it, however deep. listDocuments()/listCollections() also reach docs that have no
// data of their own (exists:false) but still hold subcollections, which a plain get() would skip.
const readTree = async (ref, tally) => {
  const snap = await ref.get();
  const data = snap.exists ? snap.data() : null;
  tally.docs++;
  tally.nonJson += countNonJson(data);
  const subcollections = {};
  for (const col of await ref.listCollections()) {
    subcollections[col.id] = await Promise.all((await col.listDocuments()).map((d) => readTree(d, tally)));
  }
  return { id: ref.id, exists: snap.exists, data, subcollections };
};
const countDocs = (nodes) => nodes.reduce((n, d) => n + 1 + countDocs(Object.values(d.subcollections).flat()), 0);
const describeVal = (v) => (typeof v === "string" ? JSON.stringify(v) : v === undefined ? "missing" : typeof v);

// Read-only. "Migrated" = non-empty string name AND ISO date string: that pair is the idempotency marker.
// Any other doc that already has a name or date field is a conflict we must not overwrite.
const planMigration = async (db) => {
  const plan = { total: 0, migrated: [], toMigrate: [], unparseable: [], conflicts: [], mismatches: [], duplicates: [], orphans: [], dogs: {}, nonJson: 0 };
  const tally = { docs: 0, nonJson: 0 };
  const byKey = new Map();
  const claim = (id, name, date) => byKey.set(`${name}|${date}`, [...(byKey.get(`${name}|${date}`) || []), id]);

  for (const ref of await db.collection("shows").listDocuments()) {
    const show = await readTree(ref, tally);
    if (!show.exists) continue; // orphans: reported below
    const { id, data } = show;
    plan.total++;
    plan.dogs[id] = (show.subcollections.dogs || []).length;
    const okName = typeof data.name === "string" && data.name.trim() !== "";
    const okDate = typeof data.date === "string" && ISO_DATE.test(data.date);
    if (okName && okDate) {
      plan.migrated.push({ id, name: data.name, date: data.date });
      claim(id, data.name, data.date);
      const parsed = parseLegacyId(id);
      if (parsed && (parsed.name !== data.name || parsed.date !== data.date)) plan.mismatches.push({ id, name: data.name, date: data.date, parsed });
      continue;
    }
    if (data.name !== undefined || data.date !== undefined) {
      const wrong = [okName ? "" : `name=${describeVal(data.name)}`, okDate ? "" : `date=${describeVal(data.date)}`].filter(Boolean);
      plan.conflicts.push({ id, wrong });
      continue;
    }
    const parsed = parseLegacyId(id);
    if (!parsed) plan.unparseable.push(id);
    else {
      plan.toMigrate.push({ id, ...parsed });
      claim(id, parsed.name, parsed.date);
    }
  }
  plan.duplicates = [...byKey].filter(([, ids]) => ids.length > 1).map(([key, ids]) => ({ key, ids }));
  plan.nonJson = tally.nonJson;

  const perShow = {};
  for (const o of await findOrphanDogs(db)) perShow[o.show] = (perShow[o.show] || 0) + 1;
  plan.orphans = Object.entries(perShow).map(([show, dogs]) => ({ show, dogs }));
  plan.blocking = plan.unparseable.length > 0 || plan.duplicates.length > 0 || plan.conflicts.length > 0;
  return plan;
};

const applyMigration = async (db, plan) => {
  for (let i = 0; i < plan.toMigrate.length; i += BATCH_LIMIT) {
    const batch = db.batch();
    for (const { id, name, date } of plan.toMigrate.slice(i, i + BATCH_LIMIT)) {
      batch.update(db.collection("shows").doc(id), { name, date });
    }
    await batch.commit();
  }
};

// Every id from listDocuments() (orphans too) with its data and all nested subcollections, as one JSON file.
const backupShows = async (db, dir) => {
  const tally = { docs: 0, nonJson: 0 };
  const refs = await db.collection("shows").listDocuments();
  const shows = [];
  for (const ref of refs) shows.push(await readTree(ref, tally));
  let text;
  try {
    text = JSON.stringify({ createdAt: new Date().toISOString(), shows });
  } catch (e) {
    throw new Error(`backup cannot be serialized to JSON (${e.message}); nothing was written`);
  }

  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `shows-${new Date().toISOString().replace(/:/g, "-")}.json`); // ":" is not valid in Windows names
  fs.writeFileSync(file, text, { mode: 0o600 }); // may hold owner data
  const back = JSON.parse(fs.readFileSync(file, "utf8")).shows;
  const ids = new Set(back.map((s) => s.id));
  if (countDocs(back) !== tally.docs || refs.some((r) => !ids.has(r.id))) {
    fs.rmSync(file); // a bad file must not be mistaken for the pre-migration state later
    throw new Error("backup failed verification (document count or show ids differ from what was read)");
  }
  return { file, shows: shows.length, docs: tally.docs };
};

const report = (plan, mode, projectId, out) => {
  out(`Project: ${projectId}   Mode: ${mode}`);
  out(`Shows: ${plan.total} | already migrated: ${plan.migrated.length} | to migrate: ${plan.toMigrate.length}`);
  out(`Non-JSON values (Timestamp/GeoPoint/Reference/Date/Buffer/NaN): ${plan.nonJson} -> JSON backup is ${plan.nonJson ? "NOT lossless for them" : "lossless"}`);
  for (const s of plan.toMigrate) out(`  [migrate] "${s.id}" -> ${JSON.stringify({ name: s.name, date: s.date })} (dogs: ${plan.dogs[s.id]})`);
  for (const s of plan.migrated) out(`  [done]    "${s.id}" -> ${JSON.stringify({ name: s.name, date: s.date })} (dogs: ${plan.dogs[s.id]})`);
  // Fields differ from the id: an old-code rename during the freeze, or a legit PR-2 rename.
  for (const m of plan.mismatches) out(`  [mismatch] "${m.id}" has ${JSON.stringify({ name: m.name, date: m.date })} but its id says ${JSON.stringify(m.parsed)} (warning only)`);
  if (plan.unparseable.length) out(`BLOCKING unparseable ids (${plan.unparseable.length}): ${plan.unparseable.map((i) => JSON.stringify(i)).join(", ")}`);
  for (const c of plan.conflicts) out(`BLOCKING conflicting fields in ${JSON.stringify(c.id)}: ${c.wrong.join(", ")}`);
  for (const d of plan.duplicates) out(`BLOCKING duplicate name|date ${JSON.stringify(d.key)}: ${d.ids.map((i) => JSON.stringify(i)).join(", ")}`);
  out(`Orphans (dogs without a show document, never touched): ${plan.orphans.length}`);
  for (const o of plan.orphans) out(`  "${o.show}": ${o.dogs} dog(s)`);
};

const rel = (file) => path.relative(process.cwd(), file); // no absolute path (username) in pasted output

// The earliest backup file is the pre-migration state; later runs back up a half-migrated state.
const firstBackup = (dir) => {
  try {
    const first = fs.readdirSync(dir).filter((f) => /^shows-.*\.json$/.test(f)).sort()[0];
    return first && rel(path.join(dir, first));
  } catch {
    return undefined;
  }
};

// Exit code: 0 ok, 1 usage / blocked / failure.
const main = async (argv, db, { out = console.log, backupDir = path.join(__dirname, "..", "backups"), projectId = "unknown" } = {}) => {
  const mode = parseMode(argv);
  if (!mode) return out(USAGE), 1;
  try {
    if (mode === "--dry-run") {
      const plan = await planMigration(db);
      report(plan, "dry-run", projectId, out);
      return plan.blocking ? 1 : 0;
    }
    const backup = await backupShows(db, backupDir); // throws before any Firestore write
    out(`Backup: ${rel(backup.file)} (${backup.shows} shows, ${backup.docs} docs in total)`);
    const plan = await planMigration(db);
    report(plan, "apply", projectId, out);
    if (plan.blocking) return out("Blocked: fix the BLOCKING items above. Nothing was written."), 1;
    await applyMigration(db, plan);
    const left = await planMigration(db);
    if (left.toMigrate.length) throw new Error(`${left.toMigrate.length} shows still not migrated`);
    out(`Done: ${plan.toMigrate.length} shows migrated, 0 left.`);
    return 0;
  } catch (e) {
    out(`FAILED: ${e.message}. Re-running --apply is safe and finishes the rest.`);
    const first = firstBackup(backupDir);
    out(first ? `Keep the FIRST backup file (${first}) — it is the pre-migration state.` : "No backup file was written.");
    return 1;
  }
};

// Same source firebase.js uses; only project_id is read from it.
const readProjectId = () => {
  const json = process.env.FIREBASE_SERVICE_ACCOUNT || fs.readFileSync(path.join(process.cwd(), "src/firebase/key.json"), "utf8");
  return JSON.parse(json).project_id;
};

if (require.main === module) {
  const argv = process.argv.slice(2);
  if (!parseMode(argv)) {
    console.log(USAGE);
    process.exitCode = 1;
  } else {
    const { db } = require("../src/firebase/firebase"); // only now: a bad command line never loads credentials
    main(argv, db, { projectId: readProjectId() })
      .catch((error) => {
        console.error(`FAILED: ${error.message}`);
        return 1;
      })
      // exit once stdout has drained: firebase-admin keeps connections open, so the process would not end on its own
      .then((code) => process.stdout.write("", () => process.exit(code)));
  }
}

module.exports = { planMigration, applyMigration, backupShows, main, readProjectId };
