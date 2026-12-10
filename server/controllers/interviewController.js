const { randomUUID } = require("node:crypto");
const Interview = require("../models/MockInterview");
const { MentorError, requireThat } = require("../services/forgeai/errors");
const { tracks, levels } = require("../services/interview/plan");
const { context } = require("../services/interview/context");
const {
  start,
  current,
  owned,
  change,
  view,
  validId,
  quota,
  expired,
  settleExpired,
} = require("../services/interview/sessions");
const { analytics } = require("../services/interview/analytics");
const { preview, addToRoadmap, saveTask } = require("../services/interview/learning");
const { runCode, submission } = require("../services/interview/coding");

function handler(fn) {
  return async (req, res) => {
    const abort = new AbortController();
    const cancel = () => abort.abort();
    res.once("close", cancel);
    const signal = AbortSignal.any([abort.signal, AbortSignal.timeout(65000)]);
    try {
      const data = await fn(req.user.id, req, signal);
      if (!res.destroyed) res.json(data);
    } catch (e) {
      const status =
        e instanceof MentorError ? e.status : e.name === "VersionError" ? 409 : e.status === 429 ? 429 : 503;
      const message =
        e instanceof MentorError
          ? e.message
          : status === 409
            ? "Session changed. Refresh the interview."
            : status === 429
              ? "The provider is busy. Please try later."
              : "Could not finish this request. Check the service configuration or retry.";
      if (!res.destroyed) res.status(status).json({ message });
    } finally {
      res.off("close", cancel);
    }
  };
}
function response(s) {
  const interview = view(s),
    q = interview.questions[interview.currentQuestionIndex];
  return {
    success: true,
    interview,
    interviewId: interview._id,
    question: q?.question,
    totalQuestions: interview.config.count,
    currentIndex: interview.currentQuestionIndex,
    completed: s.status === "completed",
    nextQuestion: s.status === "in_progress" ? q?.question : null,
  };
}
const setup = handler(async (owner, req) => {
  const key = req.query.opening;
  requireThat(
    key === undefined || (typeof key === "string" && /^[\w-]+\/\d{1,15}$/.test(key)),
    400,
    "Invalid employer opening.",
  );
  const ctx = await context(owner, key ? { useJob: true, opening: key } : {});
  return {
    types: Object.keys(tracks),
    difficulties: levels,
    defaults: {
      role: ctx.job?.title || ctx.role || "",
      company: ctx.job?.company || ctx.company || "",
      experience: ctx.experience,
      type: key ? "Job" : "Technical",
      mode: "practice",
      difficulty: ctx.recommendedDifficulty,
      topics: (ctx.job?.missing.length ? ctx.job.missing : ctx.weakTopics).slice(0, 3),
      useResume: !!key,
      useJob: !!key,
      opening: key || "",
      weakFocus: false,
      minutes: 20,
      count: 5,
      adaptive: true,
      interaction: "text",
      language: "English",
    },
    weakTopics: ctx.weakTopics,
    limits: ctx.limits,
    upcoming: ctx.upcoming,
    job: ctx.job && { matched: ctx.job.matched, missing: ctx.job.missing, source: ctx.job.source },
  };
});
const startInterview = handler(async (owner, req, signal) =>
  response(await start(owner, req.body || {}, signal)),
);
const getInterviewDetails = handler(async (owner, req) => response(await current(owner, req.params.id)));
const getFeedback = handler(async (owner, req) => {
  const s = await current(owner, req.params.id);
  requireThat(s.status === "completed", 409, "Complete the interview to view the report.");
  return response(s);
});
const act = handler(async (owner, req, signal) =>
  response(await change(owner, req.params.id, req.body || {}, signal)),
);
const submitAnswer = handler(async (owner, req, signal) => {
  // Index-based clients bind the answer to the same question even when their request is retried.
  const b = req.body || {},
    s = await current(owner, b.interviewId);
  const index = Number.isInteger(b.questionIndex) ? b.questionIndex : s.currentQuestionIndex;
  const q = s.questions[index];
  const classic = !s.rubricVersion || s.config?.classic === true;
  requireThat(
    q && (b.questionId || Number.isInteger(b.questionIndex) || classic),
    400,
    "Provide the question ID or index.",
  );
  const previous = s.questions[s.currentQuestionIndex - 1];
  if (
    classic &&
    b.questionIndex == null &&
    !b.questionId &&
    previous?.answeredAt &&
    previous.answer === b.answer
  )
    return response(s);
  if ((q.answeredAt && index < s.currentQuestionIndex) || s.status === "completed") return response(s);
  const next = await change(
    owner,
    String(s._id),
    {
      ...b,
      action: "answer",
      requestId: b.requestId || randomUUID(),
      version: b.version ?? s.__v,
      questionId: b.questionId || String(q._id),
    },
    signal,
    classic,
  );
  return response(next);
});
const getHistory = handler(async (owner, req) => {
  const filter = { user: owner };
  if (req.query.before) {
    requireThat(validId(req.query.before), 400, "Invalid history cursor.");
    filter._id = { $lt: req.query.before };
  }
  const rows = await Interview.find(filter)
    .select(
      "role company type difficulty status overallScore feedback.overall createdAt config.mode report.plan deadline leaseUntil",
    )
    .sort({ _id: -1 })
    .limit(31)
    .lean();
  const history = [];
  for (let s of rows.slice(0, 30)) {
    if (expired(s)) s = await current(owner, String(s._id));
    history.push({
      _id: s._id,
      role: s.role,
      company: s.company,
      type: s.type,
      difficulty: s.difficulty,
      status: s.status,
      overallScore: s.status === "completed" && s.feedback?.overall ? s.overallScore : null,
      mode: s.config?.mode,
      createdAt: s.createdAt,
      retakeDate: s.report?.plan?.retakeDate,
    });
  }
  return { history, next: rows.length > 30 ? history.at(-1)._id : null };
});
const run = handler(async (owner, req, signal) => {
  const s = await current(owner, req.params.id),
    q = s.questions[s.currentQuestionIndex];
  requireThat(
    s.status === "in_progress" && !expired(s) && q?.problem && req.body?.questionId === String(q._id),
    409,
    "No active coding problem.",
  );
  const code = submission(req.body.code);
  await quota(owner);
  return runCode(q.problem, code, req.body.input, signal, req.body.expected);
});
const learning = handler(async (owner, req) => {
  const s = await owned(owner, req.params.id),
    b = req.body || {};
  requireThat(s.status === "completed" && s.report?.plan, 409, "Complete an assessed interview first.");
  const plan = s.report.plan;
  if (b.action === "schedule") {
    requireThat(b.approved === true && s.report.answered, 400, "Confirm the practice date.");
    await saveTask(
      owner,
      s._id,
      "retake",
      "Interview practice · " + s.role + " · " + plan.retakeType,
      plan.retakeDate,
    );
    return { saved: true };
  }
  requireThat(Number.isInteger(b.index) && plan.tasks[b.index], 400, "Unknown revision task.");
  const task = plan.tasks[b.index];
  if (b.action === "preview") return preview(owner, task);
  requireThat(b.approved === true, 400, "Confirm the proposed change first.");
  if (b.action === "roadmap") return addToRoadmap(owner, task, b.version);
  requireThat(b.action === "task", 400, "Unknown revision action.");
  await saveTask(owner, s._id, b.index, task.title, task.due);
  return { saved: true };
});
const remove = handler(async (owner, req) => {
  requireThat(validId(req.params.id), 404, "Interview unavailable.");
  const result = await Interview.deleteOne({ user: owner, _id: req.params.id });
  requireThat(result.deletedCount, 404, "Interview unavailable.");
  return { deleted: true };
});
module.exports = {
  setup,
  startInterview,
  submitAnswer,
  getFeedback,
  getHistory,
  getInterviewDetails,
  act,
  run,
  learning,
  remove,
  getAnalytics: handler(async (owner, req) => {
    await settleExpired(owner);
    return analytics(owner, req.query);
  }),
};
