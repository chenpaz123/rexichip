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
const USAGE = "Usage: node scripts/migrate-shows-v2.js --dry-run | --apply";

const parseMode = (argv) => (argv.length === 1 && ["--dry-run", "--apply"].includes(argv[0]) ? argv[0] : null);

// Anything that is not a plain object/array/primitive (Timestamp, GeoPoint, DocumentReference, Date, Buffer)
// does not survive a JSON round trip, so the backup would not be lossless for it.
const countNonJson = (v) => {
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

// Read-only. A show is "already migrated" once it has string name and date: that is the idempotency marker.
const planMigration = async (db) => {
  const plan = { total: 0, migrated: [], toMigrate: [], unparseable: [], duplicates: [], orphans: [], dogs: {}, nonJson: 0 };
  const byKey = new Map();
  const claim = (id, name, date) => byKey.set(`${name}|${date}`, [...(byKey.get(`${name}|${date}`) || []), id]);

  for (const show of (await db.collection("shows").get()).docs) {
    const data = show.data();
    const dogs = (await show.ref.collection("dogs").get()).docs;
    plan.total++;
    plan.dogs[show.id] = dogs.length;
    plan.nonJson += countNonJson(data) + dogs.reduce((n, d) => n + countNonJson(d.data()), 0);
    if (typeof data.name === "string" && typeof data.date === "string") {
      plan.migrated.push({ id: show.id, name: data.name, date: data.date });
      claim(show.id, data.name, data.date);
      continue;
    }
    const parsed = parseLegacyId(show.id);
    if (!parsed) plan.unparseable.push(show.id);
    else {
      plan.toMigrate.push({ id: show.id, ...parsed });
      claim(show.id, parsed.name, parsed.date);
    }
  }
  plan.duplicates = [...byKey].filter(([, ids]) => ids.length > 1).map(([key, ids]) => ({ key, ids }));

  const orphanDogs = await findOrphanDogs(db);
  const perShow = {};
  for (const o of orphanDogs) {
    perShow[o.show] = (perShow[o.show] || 0) + 1;
    plan.nonJson += countNonJson(o.data);
  }
  plan.orphans = Object.entries(perShow).map(([show, dogs]) => ({ show, dogs }));
  plan.blocking = plan.unparseable.length > 0 || plan.duplicates.length > 0;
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

// Every id from listDocuments() (orphans too) with its data and all subcollections, as one JSON file.
const backupShows = async (db, dir) => {
  const shows = [];
  for (const ref of await db.collection("shows").listDocuments()) {
    const snap = await ref.get();
    const subcollections = {};
    for (const col of await ref.listCollections()) {
      subcollections[col.id] = (await col.get()).docs.map((d) => ({ id: d.id, data: d.data() }));
    }
    shows.push({ id: ref.id, exists: snap.exists, data: snap.exists ? snap.data() : null, subcollections });
  }
  const countDocs = (list) => list.reduce((n, s) => n + Object.values(s.subcollections).reduce((m, c) => m + c.length, 0), 0);

  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `shows-${new Date().toISOString().replace(/:/g, "-")}.json`); // ":" is not valid in Windows names
  fs.writeFileSync(file, JSON.stringify({ createdAt: new Date().toISOString(), shows }));

  const back = JSON.parse(fs.readFileSync(file, "utf8")).shows;
  if (back.length !== shows.length || countDocs(back) !== countDocs(shows)) throw new Error(`backup ${file} failed verification`);
  return { file, shows: shows.length, docs: countDocs(shows) };
};

const report = (plan, mode, projectId, out) => {
  out(`Project: ${projectId}   Mode: ${mode}`);
  out(`Shows: ${plan.total} | already migrated: ${plan.migrated.length} | to migrate: ${plan.toMigrate.length}`);
  out(`Non-JSON values (Timestamp/GeoPoint/Reference/Date/Buffer): ${plan.nonJson} -> JSON backup is ${plan.nonJson ? "NOT lossless for them" : "lossless"}`);
  for (const s of plan.toMigrate) out(`  [migrate] "${s.id}" -> ${JSON.stringify({ name: s.name, date: s.date })} (dogs: ${plan.dogs[s.id]})`);
  for (const s of plan.migrated) out(`  [done]    "${s.id}" -> ${JSON.stringify({ name: s.name, date: s.date })} (dogs: ${plan.dogs[s.id]})`);
  if (plan.unparseable.length) out(`BLOCKING unparseable ids (${plan.unparseable.length}): ${plan.unparseable.map((i) => JSON.stringify(i)).join(", ")}`);
  for (const d of plan.duplicates) out(`BLOCKING duplicate name|date ${JSON.stringify(d.key)}: ${d.ids.map((i) => JSON.stringify(i)).join(", ")}`);
  out(`Orphans (dogs without a show document, never touched): ${plan.orphans.length}`);
  for (const o of plan.orphans) out(`  "${o.show}": ${o.dogs} dog(s)`);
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
    out(`Backup: ${backup.file} (${backup.shows} shows, ${backup.docs} subcollection docs)`);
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
    process.exit(1);
  }
  const { db } = require("../src/firebase/firebase"); // only now: a bad command line never loads credentials
  main(argv, db, { projectId: readProjectId() }).then((code) => process.exit(code));
}

module.exports = { planMigration, applyMigration, backupShows, main, readProjectId };
