const router = require("express").Router();
const protect = require("../middleware/authMiddleware");
const api = require("../controllers/interviewController");
router.use(protect, (req, res, next) => {
  if (!/^[0-9a-f]{24}$/i.test(req.user?.id || ""))
    return res.status(401).json({ message: "Sign in to use interviews." });
  res.set("Cache-Control", "no-store");
  next();
});
router.get("/setup", api.setup);
router.post("/start", api.startInterview);
router.post("/submit", api.submitAnswer);
router.get("/feedback/:id", api.getFeedback);
router.get("/history", api.getHistory);
router.get("/analytics", api.getAnalytics);
router.get("/:id", api.getInterviewDetails);
router.post("/:id/action", api.act);
router.post("/:id/code", api.run);
router.post("/:id/learning", api.learning);
router.delete("/:id", api.remove);
module.exports = router;
