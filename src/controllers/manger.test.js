jest.mock("../firebase/firebase", () => ({ db: {} }));
const firebase = require("../firebase/firebase");
const { createShow, updateshow, deleteShow } = require("./manger");
const { findOrphanDogs } = require("../../scripts/find-orphan-dogs");
const { makeDb } = require("../test-utils/fakeFirestore");

const OLD = "תערוכת מועדון הפודל - 12.12.2023";
const dogsOf = (db, show) => [...db.store.keys()].filter((k) => k.startsWith(`shows/${show}/dogs/`));
const seed = (db, nDogs) => {
  db.store.set(`shows/${OLD}`, { desc: "old desc", KenelClubName: "x" });
  for (let i = 0; i < nDogs; i++) db.store.set(`shows/${OLD}/dogs/${1000 + i}`, { brucellaDate: "01/01/2023", i });
};

let db;
beforeEach(() => {
  for (const k of Object.keys(firebase.db)) delete firebase.db[k];
  db = makeDb(firebase.db);
});

describe("updateshow", () => {
  const old = { name: "תערוכת מועדון הפודל", date: "12.12.2023" };

  test("description-only update keeps the show and its dogs (old code deleted the show)", async () => {
    seed(db, 3);
    const res = await updateshow(old, { name: old.name, date: "2023-12-12", desc: "new desc" });
    expect(res.status).toBe(200);
    expect(db.store.get(`shows/${OLD}`)).toEqual({ desc: "new desc", KenelClubName: "x" });
    expect(dogsOf(db, OLD)).toHaveLength(3);
  });

  test("rename moves every dog (more than one batch) and removes the old show", async () => {
    seed(db, 1203);
    const NEW = "תערוכה חדשה - 13.12.2023";
    const res = await updateshow(old, { name: "תערוכה חדשה", date: "2023-12-13", desc: "d" });
    expect(res.status).toBe(200);
    expect(db.commits).toBe(3); // 1204 writes in batches of 500
    expect(dogsOf(db, NEW)).toHaveLength(1203);
    expect(db.store.get(`shows/${NEW}/dogs/1500`)).toEqual({ brucellaDate: "01/01/2023", i: 500 });
    expect(db.store.get(`shows/${NEW}`)).toEqual({ desc: "d", KenelClubName: "x" });
    expect(db.store.has(`shows/${OLD}`)).toBe(false);
    expect(dogsOf(db, OLD)).toHaveLength(0);
  });

  test("a failure midway keeps the old show and all its dogs", async () => {
    seed(db, 1203);
    db.failOnCommit = 2;
    const res = await updateshow(old, { name: "תערוכה חדשה", date: "2023-12-13", desc: "d" });
    expect(res.status).toBe(400);
    expect(db.store.has(`shows/${OLD}`)).toBe(true);
    expect(dogsOf(db, OLD)).toHaveLength(1203);
  });

  test("renaming onto an existing show is refused and changes nothing", async () => {
    seed(db, 2);
    db.store.set("shows/אחרת - 01.01.2024", { desc: "other" });
    const res = await updateshow(old, { name: "אחרת", date: "2024-01-01", desc: "d" });
    expect(res).toEqual({ message: "show already exists", status: 400 });
    expect(db.store.get("shows/אחרת - 01.01.2024")).toEqual({ desc: "other" });
    expect(dogsOf(db, OLD)).toHaveLength(2);
  });

  test("an empty or invalid date is refused instead of moving the show to '<name> - null'", async () => {
    seed(db, 2);
    for (const date of ["", undefined, "garbage"]) {
      expect(await updateshow(old, { name: old.name, date, desc: "d" })).toEqual({ message: "תאריך התערוכה לא תקין", status: 400 });
    }
    expect([...db.store.keys()].some((k) => k.includes("null"))).toBe(false);
    expect(dogsOf(db, OLD)).toHaveLength(2);
    expect((await createShow("תקין", "", "d")).status).toBe(400);
    expect(db.store.has("shows/תקין - null")).toBe(false);
  });

  test("renaming onto an id that still holds orphaned dogs is refused", async () => {
    seed(db, 2);
    db.store.set("shows/אחרת - 01.01.2024/dogs/777", { brucellaDate: "old" });
    const res = await updateshow(old, { name: "אחרת", date: "2024-01-01", desc: "d" });
    expect(res.status).toBe(400);
    expect(db.store.has("shows/אחרת - 01.01.2024")).toBe(false);
    expect(dogsOf(db, OLD)).toHaveLength(2);
  });

  test("names with ' - ' or '/' are refused", async () => {
    seed(db, 1);
    for (const name of ["a - b", "a/b", "", "   "]) {
      expect((await updateshow(old, { name, date: "2023-12-13", desc: "d" })).status).toBe(400);
    }
    expect(db.store.has(`shows/${OLD}`)).toBe(true);
  });
});

describe("createShow and deleteShow", () => {
  test("create refuses ' - ' and '/' in the name", async () => {
    expect((await createShow("בדיקה - למחיקה", "2026-12-31", "d")).status).toBe(400);
    expect((await createShow("a/b", "2026-12-31", "d")).status).toBe(400);
    expect(db.store.size).toBe(0);
    expect((await createShow("תקין", "2026-12-31", "d")).status).toBe(200);
    expect(db.store.get("shows/תקין - 31.12.2026")).toEqual({ desc: "d" });
  });

  test("delete removes the show and its dogs", async () => {
    seed(db, 4);
    const res = await deleteShow({ name: "תערוכת מועדון הפודל", date: "12.12.2023" });
    expect(res.status).toBe(200);
    expect(db.store.size).toBe(0);
  });
});

describe("findOrphanDogs", () => {
  test("lists dogs whose show document is gone, ignores live shows", async () => {
    seed(db, 1);
    db.store.set("shows/נמחקה - 01.01.2023/dogs/555", { brucellaDate: "x" });
    const orphans = await findOrphanDogs(db);
    expect(orphans).toEqual([{ show: "נמחקה - 01.01.2023", chip: "555", data: { brucellaDate: "x" } }]);
  });
});
