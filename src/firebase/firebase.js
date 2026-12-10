// firebase-admin 14 removed the namespaced admin.credential / admin.firestore() API.
const { initializeApp, cert } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const { getAuth } = require("firebase-admin/auth");
require("dotenv").config();
// On Vercel the service account JSON comes from an env var; locally from key.json (gitignored).
const serviceAccount = process.env.FIREBASE_SERVICE_ACCOUNT
  ? JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)
  : require("./key.json");
initializeApp({
  credential: cert(serviceAccount),
  databaseURL: process.env.dbURL,
});

//initialize firestore
const db = getFirestore();
const auth = getAuth();

module.exports = { db, auth };
