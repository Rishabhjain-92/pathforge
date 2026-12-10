const { createHash, randomUUID } = require("node:crypto");
const Interview = require("../../models/MockInterview");
const { Usage } = require("../../models/ForgeAI");
const { requireThat } = require("../forgeai/errors");
const { context } = require("./context");
const { configuration, makePlan, rubricVersion, bounded } = require("./plan");
const { firstQuestion, turn, analyzeSpeech, problemView } = require("./engine");
const { submission, gradeCode } = require("./coding");
const { buildReport, mean, learningResources } = require("./report");

const validId = (value) => typeof value === "string" && /^[a-f\d]{24}$/i.test(value);
const keyOk = (value) => typeof value === "string" && /^[\w-]{8,90}$/.test(value);
async function owned(owner, id) {
  requireThat(validId(id), 404, "Interview unavailable.");
  const s = await Interview.findOne({ user: owner, _id: id });
  requireThat(s, 404, "Interview unavailable.");
  return s;
}
async function quota(owner) {
  const hour = Math.floor(Date.now() / 3600000);
  try {
    await Usage.updateOne(
      { _id: "interview:" + owner + ":" + hour, count: { $lt: 80 } },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date((hour + 2) * 3600000) } },
      { upsert: true },
    );
  } catch (e) {
    if (e.code === 11000)
      requireThat(false, 429, "Hourly interview limit reached. Try again after the hour.");
    throw e;
  }
}
function clockOut(s, now) {
  if (s.activeSince) s.elapsedMs = (s.elapsedMs || 0) + Math.max(0, now - s.activeSince);
  s.activeSince = null;
}
function expired(s) {
  return s.status === "in_progress" && s.deadline && +s.deadline <= Date.now();
}
function finish(s, when = new Date()) {
  const now = s.deadline && +s.deadline < +when ? s.deadline : when;
  clockOut(s, now);
  s.status = "completed";
  s.endedAt = now;
  s.deadline = null;
  s.pendingQuestion = undefined;
  const { report, feedback } = buildReport(s, now);
  s.report = report;
  s.overallScore = report.score;
  s.feedback = feedback;
  s.context = undefined;
  s.events.push({ kind: "completed", at: now });
}
function append(s, q) {
  s.questions.push({ ...q, askedAt: new Date(), score: null });
  s.currentQuestionIndex = s.questions.length - 1;
  s.pendingQuestion = undefined;
}
async function start(owner, body, signal) {
  const config = configuration(body);
  const classic = !body.requestId && body.mode === undefined && body.count === undefined;
  if (classic) config.classic = true;
  const startKey = body.requestId ?? randomUUID();
  requireThat(keyOk(startKey), 400, "Invalid start request ID.");
  let s = await Interview.findOne({ user: owner, startKey });
  if (!s) {
    await quota(owner);
    const ctx = await context(owner, config, body.jobDescription ?? "");
    if (config.opening && ctx.job) {
      config.role = ctx.job.title;
      config.company = ctx.job.company;
    }
    if (ctx.job) config.jobFingerprint = createHash("sha256").update(ctx.job.description).digest("hex");
    const plan = makePlan(config, ctx);
    if (classic) plan.maxDepth = 0;
    const seed = {
      user: owner,
      role: config.role,
      type: config.type,
      difficulty: config.difficulty,
      company: config.company,
      status: "configured",
      startKey,
      config,
      context: ctx,
      plan,
      rubricVersion,
      overallScore: null,
      events: [{ kind: "configured", at: new Date() }],
    };
    try {
      s = await Interview.create(seed);
    } catch (e) {
      if (e.code !== 11000) throw e;
      s = await Interview.findOne({ user: owner, startKey });
    }
  }
  if (s.status !== "configured") return current(owner, s._id.toString());
  return change(owner, String(s._id), { action: "begin", version: s.__v, requestId: startKey }, signal);
}
async function upgradeLegacy(s) {
  const config = configuration({
    role: s.role,
    company: s.company,
    type: s.type,
    difficulty: s.difficulty,
    mode: "practice",
    minutes: 0,
    adaptive: false,
  });
  config.classic = true;
  s.config = config;
  s.context = await context(String(s.user), config);
  s.plan = makePlan(config, s.context);
  s.plan.maxDepth = 0;
  s.rubricVersion = "legacy-mixed";
  for (const [i, q] of s.questions.entries()) {
    q.primary = i + 1;
    q.round = config.type;
    q.topic = config.type;
    q.difficulty = config.difficulty;
    if (q.answer && q.evaluation) q.answeredAt = s.updatedAt;
    else q.score = null;
  }
  s.activeSince = new Date();
}
async function current(owner, id) {
  let s = await owned(owner, id);
  if (expired(s) && !(s.leaseUntil > new Date())) {
    try {
      finish(s);
      await s.save();
    } catch (e) {
      if (e.name !== "VersionError") throw e;
      s = await owned(owner, id);
    }
  }
  return s;
}
async function settleExpired(owner) {
  const now = new Date();
  const cursor = Interview.find({
    user: owner,
    status: "in_progress",
    deadline: { $lte: now, $ne: null },
    $or: [{ lease: null }, { leaseUntil: { $lte: now } }],
  })
    .select("_id")
    .lean()
    .cursor();
  for await (const row of cursor) await current(owner, String(row._id));
}
function view(s) {
  const done = s.status === "completed";
  const practice = (s.config?.mode || "practice") === "practice";
  const cfg = s.config || {
    mode: "practice",
    minutes: 0,
    count: 5,
    interaction: "text",
    type: s.type,
    role: s.role,
    company: s.company,
    difficulty: s.difficulty,
    language: "English",
    topics: [],
  };
  const questions = s.questions.map((q) => {
    const show = done || (practice && (q.answeredAt || q.evaluation));
    return {
      _id: q._id,
      question: q.question,
      topic: q.topic,
      round: q.round,
      difficulty: q.difficulty,
      primary: q.primary,
      parent: q.parentQuestionId,
      askedAt: q.askedAt,
      answeredAt: q.answeredAt,
      problem: problemView(q.problem),
      answer: q.answer,
      skipped: q.skipped,
      attempts: q.attempts,
      answered: !!(q.answeredAt || q.evaluation),
      ...(q.code ? { code: q.code } : {}),
      ...(practice ? { hint: q.hint } : {}),
      ...(show
        ? {
            score: q.evaluation || q.review ? q.score : null,
            evaluation: q.evaluation,
            review: q.review,
            speech: q.speech,
          }
        : {}),
    };
  });
  let score = s.overallScore;
  let feedback = s.feedback;
  if (done && !s.report && !feedback?.overall) {
    const scored = questions.filter((q) => q.answer && q.evaluation);
    score = mean(scored.map((q) => q.score));
    feedback = {
      overall: "Archived interview with " + scored.length + " evaluated answers.",
      strengths: [],
      weaknesses: [],
      tips: [],
      idealAnswers: [],
    };
  }
  return {
    _id: s._id,
    version: s.__v,
    role: s.role,
    company: s.company,
    difficulty: s.difficulty,
    type: s.type,
    status: s.status,
    config: Object.fromEntries(Object.entries(cfg).filter(([key]) => key !== "jobFingerprint")),
    createdAt: s.createdAt,
    deadline: s.deadline,
    elapsedMs: (s.elapsedMs || 0) + (s.activeSince ? Math.max(0, Date.now() - s.activeSince) : 0),
    currentQuestionIndex: s.currentQuestionIndex,
    questions,
    limits: s.context?.limits || [],
    ...(s.context?.job
      ? { jobMatch: { matched: s.context.job.matched, missing: s.context.job.missing } }
      : {}),
    ...(done ? { feedback, overallScore: score, report: s.report } : {}),
  };
}
async function change(owner, id, body, signal, classicSubmit = false) {
  const initial = await current(owner, id);
  const action = body.action;
  requireThat(
    ["begin", "answer", "skip", "advance", "pause", "resume", "end"].includes(action),
    400,
    "Unknown interview action.",
  );
  const key = body.requestId;
  requireThat(keyOk(key), 400, "Provide a unique request ID.");
  if (initial.receipts.includes(key) || initial.status === "completed") return initial;
  requireThat(
    Number.isInteger(body.version) && initial.__v === body.version,
    409,
    "Session changed. Refresh to continue.",
  );
  const lease = randomUUID();
  const s = await Interview.findOneAndUpdate(
    { _id: id, user: owner, __v: body.version, $or: [{ lease: null }, { leaseUntil: { $lte: new Date() } }] },
    { $set: { lease, leaseUntil: new Date(Date.now() + 80000) } },
    { new: true, timestamps: false },
  );
  requireThat(s, 409, "A turn is being saved. Refresh in a moment.");
  try {
    if (!s.config) await upgradeLegacy(s);
    if (expired(s)) finish(s);
    else if (action === "begin") {
      requireThat(s.status === "configured", 409, "Session is already started.");
      await quota(owner);
      const question = await firstQuestion(s, signal);
      s.startedAt = s.activeSince = new Date();
      s.deadline = s.config.minutes ? new Date(Date.now() + s.config.minutes * 60000) : null;
      s.status = "in_progress";
      append(s, question);
    } else if (action === "end") {
      finish(s);
    } else if (action === "resume") {
      requireThat(s.status === "paused", 409, "Only paused interviews can resume.");
      s.status = "in_progress";
      s.activeSince = new Date();
      s.deadline = s.config.minutes
        ? new Date(Date.now() + Math.max(0, s.config.minutes * 60000 - s.elapsedMs))
        : null;
    } else {
      requireThat(s.status === "in_progress", 409, "Resume the interview before continuing.");
      const q = s.questions[s.currentQuestionIndex];
      if (action === "pause") {
        clockOut(s, new Date());
        s.status = "paused";
        s.deadline = null;
      } else {
        requireThat(
          body.questionId === String(q?._id),
          409,
          "This question has changed. Refresh the interview.",
        );
        if (action === "advance") {
          requireThat(s.config.mode === "practice" && q.answeredAt, 409, "Submit the current answer first.");
          if (s.pendingQuestion) append(s, s.pendingQuestion);
          else finish(s);
        } else {
          const skipped = action === "skip";
          requireThat(
            !q.answeredAt || (s.config.mode === "practice" && !skipped && q.attempts < 4),
            409,
            "Continue to the next question.",
          );
          const answer = bounded(body.answer ?? "", 8000, "answer", !skipped && !q.problem);
          const code = !skipped && q.problem ? submission(body.code) : null;
          await quota(owner);
          const tests = code ? await gradeCode(q.problem, code, signal) : null;
          const speech =
            !skipped && s.config.interaction === "voice"
              ? analyzeSpeech(body.speech, answer, s.config.language)
              : null;
          const { review, candidate } = await turn(s, q, { answer, skipped, code, tests, speech }, signal);
          q.answer = skipped ? "" : answer;
          q.skipped = skipped;
          q.answeredAt = new Date();
          if (review)
            review.resources = learningResources(s.context.resources || [], q.topic, review.revision);
          q.review = review;
          q.score = review?.score ?? null;
          q.evaluation = review?.explanation || "";
          q.code = code;
          q.speech = speech;
          q.attempts += 1;
          if (expired(s)) finish(s);
          else if (s.config.mode === "practice" && !skipped && !classicSubmit) s.pendingQuestion = candidate;
          else if (candidate) append(s, candidate);
          else finish(s);
        }
      }
    }
    signal.throwIfAborted();
    s.receipts = [...s.receipts.slice(-100), key];
    if (s.status !== "completed") s.events.push({ kind: action, at: new Date() });
    if (s.events.length > 160) s.events = s.events.slice(-160);
    s.lease = undefined;
    s.leaseUntil = undefined;
    s.$where = { lease }; // A timed-out lease holder can never overwrite a newer request.
    await s.save();
    return s;
  } finally {
    await Interview.updateOne(
      { _id: id, user: owner, lease },
      { $unset: { lease: 1, leaseUntil: 1 } },
      { timestamps: false },
    );
  }
}
module.exports = { start, current, owned, change, view, validId, quota, expired, settleExpired };
