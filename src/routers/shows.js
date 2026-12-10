const express = require("express");
const router = express.Router();
const { addshow } = require("../controllers/shows");
const { requireManager } = require("../middleware/requireManager");

router.post("/addshow", requireManager, async (req, res) => {
  const response = await addshow({ KenelClubName: req.body.KenelClubName });
  res.send(response);
});

module.exports = router