const express = require("express");
const router = express.Router();
const SearchDay = require("../models/OpportunitySearchDay");
const User = require("../models/User");
const protect = require("../middleware/authMiddleware");
const { boards, plainText, readBoard, normalizeJob } = require("../services/opportunities/boards");
const {
  searchCatalog,
  findListing,
  readSnapshots,
  identifySources,
} = require("../services/opportunities/catalog");
const { assess } = require("../services/opportunities/assessment");
const { checkMessage } = require("../services/opportunities/message");
const { matchResume, takeMatchSlot } = require("../services/opportunities/match");

router.use(protect, (req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

const { Preference, Entry } = require("../models/OpportunityWorkspace");
const { parseFilters } = require("../services/opportunities/search");
router.use("/workspace", require("./opportunityWorkspaceRoutes"));
router.use("/tools", require("./opportunityToolRoutes"));

router.get("/", async (req, res) => {
  let filters;
  try {
    filters = parseFilters(req.query);
  } catch (e) {
    return res.status(400).json({ message: e.message });
  }
  const [profile, snapshots, pref, saved] = await Promise.all([
    User.findById(req.user.id).select("targetRole skills graduationYear degree experienceYears").lean(),
    readSnapshots(),
    Preference.findOne({ owner: req.user.id }).lean(),
    Entry.find({ owner: req.user.id }).sort({ updatedAt: -1 }).limit(6).select("job.title").lean(),
  ]);
  if (req.query.role === undefined) filters.role = profile?.targetRole || "";
  const interests = [
    ...new Set([profile?.targetRole, ...(pref?.history || []).slice(-5), ...saved.map((e) => e.job.title)]),
  ].filter(Boolean);
  const data = searchCatalog(snapshots, filters, Date.now(), {
    ...profile,
    interests,
    preferences: pref?.alert?.filters,
  });
  if (data.sources.every((s) => !s.checkedAt))
    return res
      .status(503)
      .set("Retry-After", "30")
      .json({ message: "Employer listings are being refreshed. Try again shortly." });
  if (filters.page === 1) {
    const day = new Date().toISOString().slice(0, 10);
    SearchDay.updateOne({ _id: day }, {
      $inc: { searches: 1, emptySearches: data.total === 0 ? 1 : 0 },
      $set: { indiaEntryLevelOpenings: data.indiaEntryLevelOpenings },
      $setOnInsert: { expiresAt: new Date(Date.parse(day) + 90 * 86400000) },
    }, { upsert: true }).catch(() => console.warn("Opportunity search counts unavailable"));
  }
  res.json(data);
});

function validateMessage(req, res, next) {
  const message = req.body?.message;
  if (typeof message !== "string" || !message.trim() || message.length > 6000) {
    return res.status(400).json({ message: "Enter a recruiter message of 1–6,000 characters." });
  }
  next();
}

router.post("/check", validateMessage, async (req, res) => {
  const sources = identifySources(req.body.message, await readSnapshots());
  res.json({ sources, ...checkMessage(req.body.message, null, sources) });
});

router.use("/:board/:id", async (req, res, next) => {
  const board = boards.find((b) => b.id === req.params.board);
  if (!board || !/^\d{1,15}$/.test(req.params.id))
    return res.status(404).json({ message: "Opening unavailable." });
  const job = await findListing(board, req.params.id);
  if (!job) return res.status(410).json({ message: "This opening is no longer in the current catalog." });
  res.locals.board = board;
  res.locals.job = job;
  next();
});

router.get("/:board/:id/application", async (req, res) => {
  const { board, job } = res.locals;
  if (!job.verification.allowApply)
    return res.status(409).json({ message: "Direct application is unavailable for this opening." });
  try {
    const post = await readBoard(board, job.id);
    if (
      String(post.id) !== job.id ||
      post.internal_job_id === null ||
      (post.application_deadline && Date.parse(post.application_deadline) <= Date.now())
    )
      return res.status(410).json({ message: "The employer has closed this opening." });
    const current = normalizeJob(board, post);
    const verification = assess({
      official: true,
      checkedAt: new Date(),
      screened: current.screened,
      findings: current.signals,
    });
    if (!verification.allowApply) return res.status(409).json({ message: verification.advice });
    res.json({ url: current.url });
  } catch (e) {
    res
      .status(e.status === 404 ? 410 : 503)
      .json({
        message:
          e.status === 404
            ? "The employer removed this opening."
            : "The employer application link could not be confirmed. Try again shortly.",
      });
  }
});

router.get("/:board/:id/details", async (req, res) => {
  const { board, job } = res.locals;
  try {
    const post = await readBoard(board, job.id);
    if (
      String(post.id) !== job.id ||
      (post.application_deadline && Date.parse(post.application_deadline) <= Date.now())
    )
      return res.sendStatus(410);
    const ranges = (post.pay_input_ranges || [])
      .filter(
        (r) =>
          Number.isFinite(r.min_cents) && Number.isFinite(r.max_cents) && typeof r.currency_type === "string",
      )
      .map((r) =>
        [
          plainText(r.title),
          r.currency_type +
            " " +
            (r.min_cents / 100).toLocaleString("en-US") +
            "–" +
            (r.max_cents / 100).toLocaleString("en-US"),
        ]
          .filter(Boolean)
          .join(" · "),
      );
    res.json({
      payRanges: ranges,
      description: plainText(post.content).slice(0, 40000),
      departments: (post.departments || []).map((d) => d.name),
      offices: (post.offices || []).map((o) => o.name),
      companyWebsite: new URL(board.careers).origin,
      industry: plainText((post.metadata || []).find((f) => /^industry$/i.test(f.name))?.value) || null,
      checkedAt: new Date(),
    });
  } catch (e) {
    res.status(e.status === 404 ? 410 : 503).json({ message: "Current posting details are unavailable." });
  }
});

router.post("/:board/:id/check", validateMessage, (req, res) => {
  res.json(checkMessage(req.body.message, res.locals.job.url));
});

router.post("/:board/:id/match", async (req, res) => {
  const user = await User.findById(req.user.id).select("resumeText").lean();
  if (!user?.resumeText?.trim())
    return res
      .status(422)
      .json({ message: "Upload a resume with readable text to compare your experience." });
  if (!(await takeMatchSlot(req.user.id))) {
    const retry = 3600 - (Math.floor(Date.now() / 1000) % 3600);
    return res
      .status(429)
      .set("Retry-After", String(retry))
      .json({ message: "Hourly match limit reached. Try again in " + Math.ceil(retry / 60) + " minutes." });
  }
  const { board, job } = res.locals;
  let posting;
  try {
    posting = await readBoard(board, job.id);
  } catch (error) {
    if (error.status === 404)
      return res.status(410).json({ message: "The employer has removed this opening." });
    return res.status(503).json({ message: "The employer’s posting is temporarily unavailable." });
  }
  if (
    String(posting.id) !== job.id ||
    !posting.content ||
    (posting.application_deadline && Date.parse(posting.application_deadline) <= Date.now())
  ) {
    return res.status(410).json({ message: "The employer’s posting is unavailable for matching." });
  }
  try {
    const result = await matchResume(plainText(posting.content), user.resumeText, require("../config/groq"));
    return res.json(result);
  } catch {
    return res
      .status(503)
      .json({ message: "A source-backed comparison is unavailable. Please try again later." });
  }
});

router.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  console.error("Opportunity API error", error.name);
  res.status(503).json({ message: "The opportunity finder is temporarily unavailable." });
});

module.exports = router;
