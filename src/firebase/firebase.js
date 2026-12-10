// firebase-admin 14 removed the namespaced admin.credential / admin.firestore() API.
const { initializeApp, cert } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
require("dotenv").config();
const serviceAccount = require("./key.json");
initializeApp({
  credential: cert(serviceAccount),
  databaseURL: process.env.dbURL,
});

//initialize firestore
const db = getFirestore();

module.exports = { db };
