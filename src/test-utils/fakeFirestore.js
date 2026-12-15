// In-memory Firestore: documents keyed by path. Like the real one, deleting a
// document leaves its subcollections in place, and a batch takes at most 500 writes.
const makeDb = (db) => {
  const store = new Map();
  const childrenOf = (path) =>
    [...store.keys()].filter((k) => k.startsWith(path + "/") && !k.slice(path.length + 1).includes("/"));
  const docRef = (path) => ({
    id: path.split("/").pop(),
    path,
    get: async () => ({ id: path.split("/").pop(), exists: store.has(path), data: () => store.get(path) }),
    set: async (data) => void store.set(path, { ...data }),
    update: async (data) => {
      if (!store.has(path)) throw new Error("NOT_FOUND");
      store.set(path, { ...store.get(path), ...data });
    },
    delete: async () => void store.delete(path),
    collection: (name) => colRef(`${path}/${name}`),
    // Names of subcollections that hold at least one document (same as the real one).
    listCollections: async () => {
      const names = new Set();
      for (const k of store.keys()) if (k.startsWith(path + "/")) names.add(k.slice(path.length + 1).split("/")[0]);
      return [...names].map((n) => colRef(`${path}/${n}`));
    },
  });
  const colRef = (path) => ({
    id: path.split("/").pop(),
    doc: (id) => docRef(`${path}/${id}`),
    limit: () => colRef(path),
    get: async () => {
      const docs = childrenOf(path).map((k) => ({
        id: k.split("/").pop(),
        exists: true,
        ref: docRef(k),
        data: () => store.get(k),
      }));
      return { docs, size: docs.length, empty: docs.length === 0, forEach: (f) => docs.forEach(f) };
    },
    // Real listDocuments() also returns ids that only have subcollections.
    listDocuments: async () => {
      const ids = new Set();
      for (const k of store.keys()) if (k.startsWith(path + "/")) ids.add(k.slice(path.length + 1).split("/")[0]);
      return [...ids].map((id) => docRef(`${path}/${id}`));
    },
  });
  Object.assign(db, {
    store,
    commits: 0,
    failOnCommit: 0, // the nth commit throws and applies nothing
    dropWrites: false, // commits "succeed" but nothing lands
    collection: (name) => colRef(name),
    batch: () => {
      const ops = [];
      return {
        set: (ref, data) => ops.push([ref.path, data, false]),
        update: (ref, data) => ops.push([ref.path, data, true]),
        commit: async () => {
          if (ops.length > 500) throw new Error("batch over 500 writes");
          db.commits++;
          if (db.commits === db.failOnCommit) throw new Error("network down");
          if (db.dropWrites) return;
          // Atomic like the real one: a missing doc fails the whole batch.
          if (ops.some(([p, , isUpdate]) => isUpdate && !store.has(p))) throw new Error("NOT_FOUND");
          ops.forEach(([p, d, isUpdate]) => store.set(p, isUpdate ? { ...store.get(p), ...d } : { ...d }));
        },
      };
    },
    recursiveDelete: async (ref) => {
      for (const k of [...store.keys()]) if (k === ref.path || k.startsWith(ref.path + "/")) store.delete(k);
    },
  });
  return db;
};

module.exports = { makeDb };
