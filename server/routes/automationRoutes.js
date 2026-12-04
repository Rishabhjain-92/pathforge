const express = require("express");
const router = express.Router();
const { getActiveUsers, recalibrateUserRoadmap } = require("../controllers/automationController");
const protectAutomation = require("../middleware/automationMiddleware");

// Protected n8n automation routes
router.get("/active-users", protectAutomation, getActiveUsers);
router.post("/recalibrate", protectAutomation, recalibrateUserRoadmap);

// n8n can trigger the same leased refresh used by the server scheduler.
router.post("/opportunities/refresh", protectAutomation, async (req, res) => {
  const { refreshCatalog } = require("../services/opportunities/catalog");
  const results = await refreshCatalog();
  res.status(Object.values(results).includes("failed") ? 503 : 200).json({ results });
});

module.exports = router;
