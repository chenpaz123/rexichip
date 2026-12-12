const express = require("express");
const path = require("path");
const firebaseWebConfig = require("../public/scripts/firebaseconfig.example.json");
const app = express();
const cors = require("cors");
const dogsrouter = require("./routers/dogs");
const showsrouter = require("./routers/shows");
const ocrrouter = require("./routers/ocr");
const visitordatarouter = require("./routers/visitor");
const mangerouter = require("./routers/manger");

app.use(
  cors({
    origin: "*",
  })
);
app.use(
  express.json({
    type: ["application/json", "text/plain", "multipart/form-data"],
  })
);

app.use(express.urlencoded({ extended: true }));
// Local dev only: Vercel ignores express.static and serves public/ from its CDN.
app.use(express.static(path.join(__dirname, "../public")));

// Existing browser ES modules import this URL. Local, gitignored JSON is served
// above when present. On Vercel, set FIREBASE_WEB_API_KEY separately per environment.
// This config is public: use a Firebase-only browser key, never a private API key
// or the Admin SDK service account. Firebase Security Rules still control data access.
app.get("/scripts/firebaseconfig.json", (req, res) => {
  const apiKey = process.env.FIREBASE_WEB_API_KEY?.trim();
  res.set("Cache-Control", "no-store");
  if (!apiKey) {
    return res.status(503).json({ error: "Firebase web configuration is unavailable" });
  }
  return res.json({ ...firebaseWebConfig, apiKey });
});

app.use(dogsrouter);
app.use(showsrouter);
app.use(ocrrouter);
app.use(visitordatarouter);
app.use(mangerouter);

app.get("/", (req, res) => {
  res.redirect("/pages/index.html");
});

module.exports = app;
