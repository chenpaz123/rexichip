const express = require("express");
const path = require("path");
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
app.use(dogsrouter);
app.use(showsrouter);
app.use(ocrrouter);
app.use(visitordatarouter);
app.use(mangerouter);

app.get("/", (req, res) => {
  res.redirect("/pages/index.html");
});

module.exports = app;
