// Read-only: lists dogs whose show document no longer exists.
// An old "update"/"delete" removed the show document but left its dogs subcollection
// behind (Firestore doesn't delete subcollections with their parent).
// Run locally:  node scripts/find-orphan-dogs.js   (needs src/firebase/key.json)

const findOrphanDogs = async (db) => {
  const orphans = [];
  // listDocuments() also returns ids that have no document but still have subcollections.
  for (const showRef of await db.collection("shows").listDocuments()) {
    if ((await showRef.get()).exists) continue;
    const dogs = await showRef.collection("dogs").get();
    dogs.forEach((dog) => orphans.push({ show: showRef.id, chip: dog.id, data: dog.data() }));
  }
  return orphans;
};

if (require.main === module) {
  const { db } = require("../src/firebase/firebase");
  findOrphanDogs(db).then((orphans) => {
    if (orphans.length === 0) return console.log("No orphaned dogs found.");
    console.log(`${orphans.length} orphaned dog(s):`);
    for (const o of orphans) console.log(`- show "${o.show}" | chip ${o.chip} |`, JSON.stringify(o.data));
  });
}

module.exports = { findOrphanDogs };
