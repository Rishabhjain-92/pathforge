const router = require("express").Router();
const multer = require("multer");
const { createHmac } = require("node:crypto");
const { SavedCheck } = require("../models/OpportunityWorkspace");
const User = require("../models/User");
const { verify, ask } = require("../services/opportunities/review");
const { takeMatchSlot } = require("../services/opportunities/match");
const { interpret, parseFilters } = require("../services/opportunities/search");
const { readSnapshots, findListing } = require("../services/opportunities/catalog");
const { boards, plainText, readBoard } = require("../services/opportunities/boards");
const { transcribe } = require("../services/opportunities/ocr");
const { profileMatch } = require("../services/opportunities/assessment");
const validText = (v, n) => typeof v === "string" && v.length <= n;
async function meter(req, res, next) {
  if (!(await takeMatchSlot("tools:" + req.user.id)))
    return res.status(429).json({ message: "Hourly analysis limit reached." });
  next();
}
router.post("/intent", async (req, res) => {
  const query = req.body?.query;
  if (!validText(query, 200) || !query.trim())
    return res.status(400).json({ message: "Enter a search of up to 200 characters." });
  const intent = interpret(query);
  let fallback;
  try {
    fallback = parseFilters(intent);
  } catch (error) {
    return res.status(400).json({ message: error.message });
  }
  if (!process.env.GROQ_API_KEY || !(await takeMatchSlot("intent:" + req.user.id)))
    return res.json({ filters: fallback });
  try {
    const output = await ask(
      "Translate the job search into JSON using only explicit constraints. Use keys role, location, skill, mode (Remote/Hybrid/On-site), type (Internship/Full-time/Jobs), level (Fresher/Experienced), market (India only/Worldwide), indianEmployer (true only for explicitly Indian companies), graduation, minPay, maxPay, currency, period. Return string values. Use a short related standard title for role; skip unknowns.",
      { query },
    );
    res.json({
      filters: parseFilters({
        ...output,
        ...intent,
        role: typeof output?.role === "string" ? output.role : intent.role,
      }),
    });
  } catch {
    res.json({ filters: fallback });
  }
});
router.post("/verify", meter, async (req, res) => {
  const { message = "", url = "", company = "", recruiter = "", location = "", ai = false } = req.body || {};
  if (
    !validText(message, 16000) ||
    !validText(url, 2048) ||
    !validText(company, 120) ||
    !validText(recruiter, 254) ||
    !validText(location, 120) ||
    (!message.trim() && !url.trim()) ||
    (url && !/^https?:\/\/\S+$/i.test(url)) ||
    (recruiter && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(recruiter))
  )
    return res.status(400).json({ message: "Enter a posting or HTTP(S) link and valid contact details." });
  const input = { message, url, company, recruiter, location };
  const report = await verify(input, await readSnapshots(), ai === true);
  if (req.body.save === true) {
    const key = createHmac("sha256", process.env.JWT_SECRET).update(JSON.stringify(input)).digest("hex");
    const source = report.sources.length === 1 ? report.sources[0] : null;
    const indicators = [
      ...new Set(
        report.findings.map((f) =>
          f.label.startsWith("AI review") ? "AI flagged wording for review" : f.label,
        ),
      ),
    ];
    await SavedCheck.updateOne(
      { owner: req.user.id, key },
      {
        $set: {
          risk: report.risk,
          score: report.score,
          title: source?.title || "Submitted posting",
          indicators,
          source: source?.url || null,
          reviewedAt: report.reviewedAt,
          expiresAt: new Date(Date.now() + 60 * 86400000),
        },
      },
      { upsert: true },
    );
    report.saved = true;
  }
  res.json(report);
});
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 3 * 1024 * 1024, files: 1, fields: 0, parts: 2 },
}).single("image");
router.post(
  "/ocr",
  meter,
  (req, res, next) =>
    upload(req, res, (e) =>
      e ? res.status(400).json({ message: "Upload one PNG or JPEG up to 3 MB." }) : next(),
    ),
  async (req, res) => {
    if (!req.file) return res.status(400).json({ message: "Choose a screenshot." });
    try {
      res.json({ text: await transcribe(req.file.buffer) });
    } catch (e) {
      res.status(e.status || 503).json({ message: e.message });
    }
  },
);
router.post("/career/:board/:id", meter, async (req, res) => {
  const kind = req.body?.kind;
  const board = boards.find((b) => b.id === req.params.board);
  if (
    !board ||
    !/^\d{1,15}$/.test(req.params.id) ||
    !["Cover letter", "Interview practice", "Learning roadmap"].includes(kind)
  )
    return res.sendStatus(400);
  const job = await findListing(board, req.params.id);
  if (!job) return res.status(410).json({ message: "Opening has closed." });
  const user = await User.findById(req.user.id).select("skills resumeText targetRole").lean();
  const match = profileMatch(job, user || {});
  try {
    const posting = await readBoard(board, job.id);
    const resume = (user?.resumeText || "")
      .replace(/\S+@\S+\.\S+|(?:\+?\d[\s().-]*){9,}/g, "[redacted]")
      .slice(0, 9000);
    if (
      String(posting.id) !== job.id ||
      !posting.content ||
      (posting.application_deadline && Date.parse(posting.application_deadline) <= Date.now())
    )
      return res.status(410).json({ message: "Opening unavailable." });
    if (kind === "Cover letter") {
      const description = plainText(posting.content).slice(0, 14000);
      const selection = await ask(
        'Select evidence for a short cover letter. Return JSON {"requirement":"one exact short phrase from the posting", "evidence":["up to two exact short first-person achievement or experience excerpts from the resume"]}. Exclude personal identifiers and contact details. Omit uncertain claims.',
        { description, resume },
      );
      const quoted = (s, source) =>
        typeof s === "string" &&
        s.length >= 5 &&
        s.length <= 240 &&
        !s.includes("[redacted]") &&
        source.includes(s);
      const requirement = quoted(selection.requirement, description) ? selection.requirement : null;
      const evidence = Array.isArray(selection.evidence)
        ? [...new Set(selection.evidence.filter((s) => quoted(s, resume)))].slice(0, 2)
        : [];
      const paragraphs = [
        "Dear hiring team,",
        "I am applying for the " + job.title + " position at " + board.name + ".",
      ];
      if (requirement)
        paragraphs.push("I am especially interested in this part of the role: “" + requirement + "”.");
      if (evidence.length)
        paragraphs.push(
          "My resume includes the following relevant work:\n" + evidence.map((s) => "• " + s).join("\n"),
        );
      else if (match.matched.length)
        paragraphs.push("My listed skills include " + match.matched.join(", ") + ".");
      paragraphs.push(
        "I would welcome the opportunity to discuss how I could contribute to your team. Thank you for considering my application.",
      );
      return res.json({ text: paragraphs.join("\n\n") });
    }
    const answer = await ask(
      'Produce the requested career preparation material as JSON {"text":"plain text"}. For interviews include technical, HR and behavioral questions. For roadmaps give actions for missing skills and weekly milestones.',
      {
        kind,
        role: job.title,
        company: board.name,
        posting: plainText(posting.content).slice(0, 14000),
        skills: user?.skills,
        match,
        resume,
      },
    );
    if (typeof answer.text !== "string" || !answer.text.trim()) throw new Error();
    res.json({ text: answer.text.slice(0, 10000) });
  } catch {
    res.status(503).json({ message: "Career preparation is temporarily unavailable." });
  }
});
module.exports = router;
