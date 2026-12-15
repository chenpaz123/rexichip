// firebase-admin 14 removed the namespaced admin.credential / admin.firestore() API.
const { initializeApp, getApps, cert } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const { getAuth } = require("firebase-admin/auth");
require("dotenv").config();
const fs = require("fs");
const path = require("path");
// On Vercel the service account JSON comes from an env var; locally from key.json (gitignored).
const serviceAccount = process.env.FIREBASE_SERVICE_ACCOUNT
  ? JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)
  : JSON.parse(fs.readFileSync(path.join(process.cwd(), "src/firebase/key.json"), "utf8")); // read, not require(): the bundler must never copy the key
// getApps() first: `next dev` re-evaluates this module and a second initializeApp() throws.
const app =
  getApps()[0] ??
  initializeApp({
    credential: cert(serviceAccount),
    databaseURL: process.env.dbURL,
  });

//initialize firestore
const db = getFirestore(app);
const auth = getAuth(app);

module.exports = { db, auth };
