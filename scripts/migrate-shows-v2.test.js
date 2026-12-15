const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const { makeDb } = require("../src/test-utils/fakeFirestore");
const { planMigration, main, readProjectId } = require("./migrate-shows-v2");

const LEGACY = "תערוכת מועדון הפודל - 12.12.2023";
const lines = [];
const run = (argv, db, backupDir) => main(argv, db, { out: (l) => lines.push(l), backupDir, projectId: "demo-proj" });
const text = () => lines.join("\n");
const snap = (db) => JSON.stringify([...db.store]);
const seedShow = (db, id, nDogs, data = { desc: "old desc", KenelClubName: "x" }) => {
  db.store.set(`shows/${id}`, data);
  for (let i = 0; i < nDogs; i++) db.store.set(`shows/${id}/dogs/${1000 + i}`, { owner: "SECRET-OWNER", i });
};
const readBackup = (dir) => {
  const files = fs.readdirSync(dir);
  expect(files).toHaveLength(1);
  return JSON.parse(fs.readFileSync(path.join(dir, files[0]), "utf8"));
};

let db, dir;
beforeEach(() => {
  lines.length = 0;
  db = makeDb({});
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "mig-"));
});
afterEach(() => {
  jest.restoreAllMocks();
  fs.rmSync(dir, { recursive: true, force: true });
});

test("dry-run on 1 show with 1000 dogs reports correctly and changes nothing", async () => {
  seedShow(db, LEGACY, 1000);
  const before = snap(db);
  expect(await run(["--dry-run"], db, dir)).toBe(0);
  expect(snap(db)).toBe(before);
  expect(db.commits).toBe(0);
  expect(fs.readdirSync(dir)).toHaveLength(0);
  expect(text()).toContain("Project: demo-proj");
  expect(text()).toContain(`"${LEGACY}" -> {"name":"תערוכת מועדון הפודל","date":"2023-12-12"} (dogs: 1000)`);
  expect(text()).toContain("to migrate: 1");
  expect(text()).toContain("lossless");
  expect(text()).not.toContain("SECRET-OWNER");
});

test("apply sets name and date, keeps id, desc, other fields and every dog; backup holds show and dogs", async () => {
  seedShow(db, LEGACY, 1000);
  const dogsBefore = JSON.stringify([...db.store].filter(([k]) => k.includes("/dogs/")));
  expect(await run(["--apply"], db, dir)).toBe(0);
  expect(db.store.get(`shows/${LEGACY}`)).toEqual({ desc: "old desc", KenelClubName: "x", name: "תערוכת מועדון הפודל", date: "2023-12-12" });
  expect(JSON.stringify([...db.store].filter(([k]) => k.includes("/dogs/")))).toBe(dogsBefore);
  expect(db.store.size).toBe(1001);
  expect(db.commits).toBe(1);
  const backup = readBackup(dir);
  expect(backup.shows).toHaveLength(1);
  expect(backup.shows[0]).toMatchObject({ id: LEGACY, exists: true, data: { desc: "old desc", KenelClubName: "x" } }); // the pre-migration data
  expect(backup.shows[0].data.name).toBeUndefined();
  expect(backup.shows[0].subcollections.dogs).toHaveLength(1000);
  expect(text()).toContain("0 left");
  expect(path.isAbsolute(lines[0].slice("Backup: ".length).split(" (")[0])).toBe(false); // printed relative to the cwd
  expect(fs.statSync(path.join(dir, fs.readdirSync(dir)[0])).mode & 0o777).toBe(0o600);
});

test("a second apply writes nothing", async () => {
  seedShow(db, LEGACY, 5);
  await run(["--apply"], db, dir);
  const after = snap(db);
  const commits = db.commits;
  expect(await run(["--apply"], db, dir)).toBe(0);
  expect(db.commits).toBe(commits);
  expect(snap(db)).toBe(after);
});

test("a failure midway leaves the first chunk done, and a re-run finishes the rest", async () => {
  for (let i = 0; i < 600; i++) seedShow(db, `show${i} - 01.01.2026`, 0);
  db.failOnCommit = 2;
  expect(await run(["--apply"], db, dir)).toBe(1);
  expect(text()).toContain("FAILED");
  const migrated = [...db.store.values()].filter((d) => d.name).length;
  expect(migrated).toBe(500);
  const firstChunk = JSON.stringify([...db.store].slice(0, 500));

  db.failOnCommit = 0;
  expect(await run(["--apply"], db, dir)).toBe(0);
  expect([...db.store.values()].every((d) => d.name && d.date === "2026-01-01")).toBe(true);
  expect(JSON.stringify([...db.store].slice(0, 500))).toBe(firstChunk);
  expect(db.commits).toBe(3);
});

test("strict dates: single-digit day/month and two-digit year are unparseable", async () => {
  seedShow(db, "x - 1.1.2026", 0);
  seedShow(db, "x - 01.01.26", 0);
  const plan = await planMigration(db);
  expect(plan.unparseable.sort()).toEqual(["x - 01.01.26", "x - 1.1.2026"]);
  expect(plan.toMigrate).toEqual([]);
});

test("a name containing ' - ' is split at the last separator", async () => {
  const id = "בדיקת Claude - למחיקה - 31.12.2026";
  seedShow(db, id, 0);
  await run(["--apply"], db, dir);
  expect(db.store.get(`shows/${id}`)).toMatchObject({ name: "בדיקת Claude - למחיקה", date: "2026-12-31" });
});

test("unparseable ids are reported and block apply with zero writes", async () => {
  seedShow(db, "garbage", 1);
  seedShow(db, "x - 31.02.2026", 0);
  seedShow(db, "x - ", 0);
  seedShow(db, " - 01.01.2026", 0); // empty name
  seedShow(db, LEGACY, 0);
  const before = snap(db);
  expect(await run(["--apply"], db, dir)).toBe(1);
  expect(snap(db)).toBe(before);
  expect(db.commits).toBe(0);
  for (const id of ["garbage", "x - 31.02.2026", "x - ", " - 01.01.2026"]) expect(text()).toContain(JSON.stringify(id));
  expect(text()).toContain("BLOCKING unparseable");
  expect(await run(["--dry-run"], db, dir)).toBe(1);
});

test("a doc with a name or date that is not a valid pair is a conflict: reported, blocks, never overwritten", async () => {
  const cases = {
    "c1 - 01.01.2026": { name: "Custom" },
    "c2 - 01.01.2026": { name: "A", date: 12345 },
    "c3 - 01.01.2026": { name: "B", date: "02.02.2026" },
    "c4 - 01.01.2026": { name: "", date: "x" },
    "c5 - 01.01.2026": { date: "2026-01-01" },
  };
  for (const [id, data] of Object.entries(cases)) seedShow(db, id, 0, data);
  seedShow(db, LEGACY, 0);
  const before = snap(db);
  expect(await run(["--apply"], db, dir)).toBe(1);
  expect(snap(db)).toBe(before);
  expect(db.commits).toBe(0);
  const plan = await planMigration(db);
  expect(plan.conflicts.map((c) => c.id).sort()).toEqual(Object.keys(cases));
  expect(plan.migrated).toEqual([]);
  expect(text()).toContain('BLOCKING conflicting fields in "c1 - 01.01.2026": date=missing');
  expect(text()).toContain('"c2 - 01.01.2026": date=number');
  expect(text()).toContain('"c3 - 01.01.2026": date="02.02.2026"');
  expect(text()).toContain('"c4 - 01.01.2026": name="", date="x"');
  expect(text()).toContain('"c5 - 01.01.2026": name=missing');
});

test("a done doc whose fields differ from its legacy id gets a non-blocking [mismatch] warning", async () => {
  seedShow(db, "Old - 01.01.2026", 0, { name: "New", date: "2026-01-01" });
  seedShow(db, "Same - 02.02.2026", 0, { name: "Same", date: "2026-02-02" });
  seedShow(db, "autoId9", 0, { name: "Whatever", date: "2026-03-03" }); // id does not parse: no warning
  expect(await run(["--dry-run"], db, dir)).toBe(0);
  expect(text()).toContain('[mismatch] "Old - 01.01.2026"');
  expect(text().match(/\[mismatch\]/g)).toHaveLength(1);
});

test("a migrated show produces no mismatch afterwards", async () => {
  seedShow(db, LEGACY, 0);
  await run(["--apply"], db, dir);
  lines.length = 0;
  expect(await run(["--dry-run"], db, dir)).toBe(0);
  expect(text()).not.toContain("[mismatch]");
});

test("duplicate name+date after trimming, or against an already migrated show, blocks", async () => {
  seedShow(db, "a - 01.01.2026", 0);
  seedShow(db, " a  - 01.01.2026", 0); // trims to the same name
  let before = snap(db);
  expect(await run(["--apply"], db, dir)).toBe(1);
  expect(text()).toContain("BLOCKING duplicate");
  expect(snap(db)).toBe(before);

  db = makeDb({});
  seedShow(db, "a - 01.01.2026", 0);
  seedShow(db, "autoId1", 0, { name: "a", date: "2026-01-01" });
  before = snap(db);
  expect(await run(["--apply"], db, dir)).toBe(1);
  expect(snap(db)).toBe(before);
});

test("orphan dogs are reported with counts, backed up, never touched or turned into a show", async () => {
  seedShow(db, LEGACY, 1);
  db.store.set("shows/נמחקה - 01.01.2023/dogs/1", { owner: "SECRET-OWNER" });
  db.store.set("shows/נמחקה - 01.01.2023/dogs/2", { owner: "SECRET-OWNER" });
  const orphanBefore = JSON.stringify([...db.store].filter(([k]) => k.includes("נמחקה")));
  expect(await run(["--apply"], db, dir)).toBe(0);
  expect(text()).toContain('"נמחקה - 01.01.2023": 2 dog(s)');
  expect(text()).not.toContain("SECRET-OWNER");
  expect(db.store.has("shows/נמחקה - 01.01.2023")).toBe(false);
  expect(JSON.stringify([...db.store].filter(([k]) => k.includes("נמחקה")))).toBe(orphanBefore);
  const orphan = readBackup(dir).shows.find((s) => s.id === "נמחקה - 01.01.2023");
  expect(orphan).toMatchObject({ exists: false, data: null });
  expect(orphan.subcollections.dogs).toHaveLength(2);
});

test("an autoId show that already has name and date counts as done and is untouched", async () => {
  seedShow(db, "k3Jd9sLm", 3, { name: "תערוכה", date: "2026-05-01", desc: "d" });
  const plan = await planMigration(db);
  expect(plan.toMigrate).toEqual([]);
  expect(plan.migrated).toEqual([{ id: "k3Jd9sLm", name: "תערוכה", date: "2026-05-01" }]);
  const before = snap(db);
  expect(await run(["--apply"], db, dir)).toBe(0);
  expect(snap(db)).toBe(before);
  expect(db.commits).toBe(0);
});

test("a failed backup write means zero Firestore writes", async () => {
  seedShow(db, LEGACY, 2);
  const before = snap(db);
  const notADir = path.join(dir, "file");
  fs.writeFileSync(notADir, "x");
  expect(await run(["--apply"], db, notADir)).toBe(1);
  expect(text()).toContain("FAILED");
  expect(db.commits).toBe(0);
  expect(snap(db)).toBe(before);
});

test("backup walks nested subcollections and docs that have no data but a subcollection", async () => {
  seedShow(db, LEGACY, 0);
  db.store.set(`shows/${LEGACY}/dogs/2`, { owner: "o" });
  db.store.set(`shows/${LEGACY}/dogs/2/vax/9`, { shot: "rabies" });
  db.store.set(`shows/${LEGACY}/dogs/1/vax/7`, { shot: "x" }); // dog 1 has no document of its own
  db.store.set("shows/נמחקה - 01.01.2023/dogs/3/vax/5", { shot: "y" }); // orphan, nested
  expect(await run(["--apply"], db, dir)).toBe(0);
  const shows = readBackup(dir).shows;
  const dogs = shows.find((s) => s.id === LEGACY).subcollections.dogs;
  expect(dogs.find((d) => d.id === "2").subcollections.vax).toEqual([expect.objectContaining({ id: "9", data: { shot: "rabies" } })]);
  expect(dogs.find((d) => d.id === "1")).toMatchObject({ exists: false, data: null });
  expect(dogs.find((d) => d.id === "1").subcollections.vax[0].data).toEqual({ shot: "x" });
  const orphan = shows.find((s) => s.id === "נמחקה - 01.01.2023");
  expect(orphan.subcollections.dogs[0].subcollections.vax[0].data).toEqual({ shot: "y" });
  expect(text()).toContain("8 docs in total"); // 2 shows + 3 dogs + 3 vax
});

test("a backup that does not match what was read fails verification before any write", async () => {
  const corruptions = [
    (j) => j.shows.pop(), // a show id missing
    (j) => j.shows[0].subcollections.dogs[0].subcollections.vax.pop(), // same ids, one nested doc lost
  ];
  for (const corrupt of corruptions) {
    db = makeDb({});
    seedShow(db, LEGACY, 2);
    db.store.set("shows/other - 01.01.2024", { desc: "o" });
    db.store.set(`shows/${LEGACY}/dogs/1000/vax/1`, { s: 1 });
    lines.length = 0;
    const real = fs.writeFileSync;
    const spy = jest.spyOn(fs, "writeFileSync").mockImplementation((f, t, o) => {
      const j = JSON.parse(t);
      corrupt(j);
      return real(f, JSON.stringify(j), o);
    });
    const before = snap(db);
    expect(await run(["--apply"], db, dir)).toBe(1);
    expect(text()).toContain("failed verification");
    expect(db.commits).toBe(0);
    expect(snap(db)).toBe(before);
    expect(fs.readdirSync(dir)).toHaveLength(0); // the bad file is removed
    spy.mockRestore();
  }
});

test("a value JSON cannot serialize fails with a clear message before any write", async () => {
  class Ref {
    constructor() {
      this.self = this; // like a DocumentReference holding its Firestore client
    }
  }
  seedShow(db, LEGACY, 1, { desc: "d" });
  db.store.set(`shows/${LEGACY}/dogs/1000`, { ref: new Ref() });
  expect(await run(["--apply"], db, dir)).toBe(1);
  expect(text()).toContain("backup cannot be serialized to JSON");
  expect(db.commits).toBe(0);
  expect(fs.readdirSync(dir)).toHaveLength(0);
});

test("a commit that silently does not land fails the final check", async () => {
  seedShow(db, LEGACY, 1);
  db.dropWrites = true;
  expect(await run(["--apply"], db, dir)).toBe(1);
  expect(text()).toContain("still not migrated");
  expect(text()).not.toContain("Done:");
});

test("on FAILED the earliest backup file is named as the one to keep", async () => {
  for (let i = 0; i < 600; i++) seedShow(db, `show${i} - 01.01.2026`, 0);
  db.failOnCommit = 2;
  await run(["--apply"], db, dir);
  const first = fs.readdirSync(dir)[0];
  expect(text()).toMatch(/Keep the FIRST backup file \(.*shows-.*\.json\) — it is the pre-migration state\./);
  expect(text()).toContain(first);
  lines.length = 0;
  db.failOnCommit = db.commits + 2; // the re-run fails again: still points at the first file, not the newer one
  for (let i = 600; i < 1200; i++) seedShow(db, `show${i} - 01.01.2026`, 0);
  await new Promise((r) => setTimeout(r, 5)); // distinct backup timestamp
  await run(["--apply"], db, dir);
  expect(fs.readdirSync(dir).length).toBeGreaterThan(1);
  expect(text()).toContain(first);
});

test("no flag, an unknown flag or both flags print usage, exit 1 and read nothing", async () => {
  db.collection = jest.fn();
  for (const argv of [[], ["--foo"], ["--dry-run", "--apply"], ["--apply", "x"]]) {
    lines.length = 0;
    expect(await run(argv, db, dir)).toBe(1);
    expect(text()).toContain("Usage:");
  }
  expect(db.collection).not.toHaveBeenCalled();
});

test("run directly with no flag prints usage and exits 1 without loading Firebase", () => {
  const res = spawnSync(process.execPath, [path.join(__dirname, "migrate-shows-v2.js")], { encoding: "utf8", cwd: dir });
  expect(res.status).toBe(1);
  expect(res.stdout).toContain("Usage:");
  expect(res.stderr).toBe(""); // loading firebase.js here would fail on the missing key.json
});

test("non-JSON values are counted so the report says the backup is not lossless", async () => {
  class Timestamp {}
  seedShow(db, LEGACY, 0, { desc: "d", created: new Timestamp(), nested: { when: new Date(0) } });
  let plan = await planMigration(db);
  expect(plan.nonJson).toBe(2);
  db.store.set(`shows/${LEGACY}/dogs/1`, { seen: new Timestamp() }); // inside a dog
  db.store.set("shows/gone - 01.01.2023/dogs/1", { seen: new Timestamp() }); // inside an orphan
  db.store.set(`shows/${LEGACY}/dogs/2`, { weight: NaN }); // NaN becomes null in JSON
  db.store.set(`shows/${LEGACY}/dogs/3`, { weight: Infinity });
  db.store.set(`shows/${LEGACY}/dogs/4`, { weight: 4.5, tags: ["a", 1] }); // plain: not counted
  plan = await planMigration(db);
  expect(plan.nonJson).toBe(6);
  await run(["--dry-run"], db, dir);
  expect(text()).toContain("NOT lossless");
});

test("readProjectId reads only project_id from the service account env", () => {
  process.env.FIREBASE_SERVICE_ACCOUNT = JSON.stringify({ project_id: "demo-proj" });
  try {
    expect(readProjectId()).toBe("demo-proj");
  } finally {
    delete process.env.FIREBASE_SERVICE_ACCOUNT;
  }
});
