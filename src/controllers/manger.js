const { db } = require("../firebase/firebase");
const { fixdatetodot } = require("../utils/fixdate");

// A show's Firestore id is "<name> - <date>" and the app splits it on " - ",
// so a name containing " - " can never be updated or deleted; "/" isn't allowed in ids.
const isValidShowName = (name) => typeof name === "string" && name.trim() !== "" && !/ - |\//.test(name);
const INVALID_NAME = { message: "שם התערוכה לא יכול להכיל ' - ' או '/'", status: 400 };
// fixdatetodot returns null for an empty or unparseable date; it must never become part of an id.
const INVALID_DATE = { message: "תאריך התערוכה לא תקין", status: 400 };
// Firestore allows at most 500 writes per batch.
const BATCH_LIMIT = 500;
/**
 * Creates a new show in the database with a given showName and date.
 *
 * @param {string} showName - The name of the show.
 * @param {string} date - The date of the show.
 * @param {string} desc - The description of the show.
 * @returns {Object} An object containing a status code and a message.
 */

const createShow = async (showName, date, desc) => {
  if (!isValidShowName(showName)) return INVALID_NAME;
  date = fixdatetodot(date);
  if (!date) return INVALID_DATE;
  const show = await db.collection("shows").doc(`${showName} - ${date}`);
  //set the desc as a field in the show document
  const showdesc = await db
    .collection("shows")
    .doc(`${showName} - ${date}`);

  try {
    if ((await show.get()).exists) {
      return {
        message: "show already exists",
        status: 400,
      };
    }
    await show.set({});
    await showdesc.set({ desc: desc });
    return {
      message: "show created",
      status: 200,
    };
  } catch (error) {
    return {
      error: error,
      status: 400,
    };
  }
};

/**
 * Retrieves all the shows from the database.
 *
 * @returns {Object} An object containing a status code, a message, and an array of show objects.
 */
const getallshows = async () => {
  //create an array to store the shows names
  const shows = [];
  //get all the shows from the database
  const showsdata = await db.collection("shows").get();
  //check if there are any shows
  if (showsdata.empty) {
    return {
      shows: shows,
      message: "no shows available",
      status: 400,
    };
  } else {
    //split the show name and date
    showsdata.forEach((show) => {
      const showName = show.id.split(" - ");
      shows.push({
        name: showName[0],
        date: showName[1],
        desc: show.data().desc,
      });
    });
    //return the array
    return {
      shows: shows,
      message: "shows returned",
      status: 200,
    };
  }
};

/**
 * Deletes a show from the database.
 *
 * @param {Object} show - The show object to be deleted.
 * @returns {Object} An object containing a status code and a message.
 */
const deleteShow = async (show) => {
  console.log(show);
  console.log("in func");
  const showName = `${show.name} - ${show.date}`;
  const showdoc = await db.collection("shows").doc(`${showName}`);
  try {
    if (!(await showdoc.get()).exists) {
      return {
        message: "show does not exist",
        status: 400,
      };
    }
    // recursiveDelete also removes the show's dogs subcollection; doc.delete() would orphan it.
    await db.recursiveDelete(showdoc);
    return {
      message: "show deleted",
      status: 200,
    };
  } catch (error) {
    return {
      error: error,
      status: 400,
    };
  }
};
/**
 * Updates an existing show in the database with new information.
 *
 * @param {Object} oldshow - The old show object to be updated.
 * @param {Object} updatedshow - The new show object containing updated information.
 * @returns {Object} An object containing a status code and a message.
 */

const updateshow = async (oldshow, updatedshow) => {
  console.log(oldshow, updatedshow);
  const oldshowdoc = db.collection("shows").doc(`${oldshow.name} - ${oldshow.date}`);
  if (!isValidShowName(updatedshow.name)) return INVALID_NAME;
  updatedshow.date = fixdatetodot(updatedshow.date);
  if (!updatedshow.date) return INVALID_DATE;
  const newshowdoc = db.collection("shows").doc(`${updatedshow.name} - ${updatedshow.date}`);
  try {
    const oldSnap = await oldshowdoc.get();
    if (!oldSnap.exists) {
      return {
        message: "show does not exist",
        status: 400,
      };
    }
    // Same name and date: only the description changes. (The old code wrote the
    // new doc and then deleted the "old" one, which was the same doc.)
    if (newshowdoc.id === oldshowdoc.id) {
      await oldshowdoc.update({ desc: updatedshow.desc });
      return { message: "show updated", status: 200 };
    }
    if ((await newshowdoc.get()).exists) {
      return { message: "show already exists", status: 400 };
    }
    // Dogs orphaned there by the old update/delete would mix in; see scripts/find-orphan-dogs.js.
    if (!(await newshowdoc.collection("dogs").limit(1).get()).empty) {
      return { message: "the new name and date still hold dogs from a deleted show", status: 400 };
    }
    // Rename: copy the show and every dog first, check they all arrived, and only
    // then delete the old show, so a failure midway can leave a copy but never lose dogs.
    // shortcut: a dog written to the old show while this runs is lost; renames are rare
    // and done by a manager, upgrade to a transaction-based move if that changes.
    const dogs = (await oldshowdoc.collection("dogs").get()).docs;
    const writes = [[newshowdoc, { ...oldSnap.data(), desc: updatedshow.desc }]];
    dogs.forEach((dog) => writes.push([newshowdoc.collection("dogs").doc(dog.id), dog.data()]));
    for (let i = 0; i < writes.length; i += BATCH_LIMIT) {
      const batch = db.batch();
      writes.slice(i, i + BATCH_LIMIT).forEach(([ref, data]) => batch.set(ref, data));
      await batch.commit();
    }
    const copied = (await newshowdoc.collection("dogs").get()).size;
    if (copied !== dogs.length) {
      return {
        message: `copied ${copied} of ${dogs.length} dogs; the old show was kept`,
        status: 500,
      };
    }
    await db.recursiveDelete(oldshowdoc);
    return {
      message: "show updated",
      status: 200,
    };
  } catch (error) {
    console.error("updateshow failed:", error);
    return {
      error: String(error),
      status: 400,
    };
  }
};
module.exports = {
  isValidShowName,
  createShow,
  getallshows,
  deleteShow,
  updateshow,
};
