const User = require("../../models/User");
const Interview = require("../../models/MockInterview");
const { Memory, Task, Conversation } = require("../../models/ForgeAI");
const { Entry } = require("../../models/OpportunityWorkspace");
const { portfolioEvidence } = require("./portfolio");
const { matchingJobs, reviewOpening, compareOpenings } = require("./openings");
const { messageLinks } = require("../opportunities/message");
const { roleGap } = require("../roleGap");
const { currentInsights, raiseReminders } = require("./insights");
const rules = require("../../config/forgeAI.json");
const { assessInterviews, roadmapFacts, clean, list, json, day, terms } = require("./intelligence");
const { requireThat } = require("./errors");

const privacy = s => clean(s, 240).replace(/\S+@\S+\.\S+|https?:\/\/\S+|(?:\+?\d[\s().-]*){9,}/gi, "[redacted]");
const safeList = v => list(v).map(privacy);
async function createContext(owner, question = "", conversationId) {
  const [user, memories] = await Promise.all([
    User.findById(owner).select("targetRole targetCompany timeline skills updatedAt").lean(),
    Memory.find({ owner }).select("kind value updatedAt").sort({ updatedAt: -1 }).limit(32).lean(),
  ]);
  requireThat(user, 404, "Career profile unavailable.");
  const profile = {
    source: "PathForge profile (entered by the user or extracted from an uploaded resume)",
    targetRole: clean(user.targetRole), targetCompany: clean(user.targetCompany),
    timelineMonths: user.timeline ?? null, skills: list(user.skills, 60), at: user.updatedAt,
  };
  const gap = roleGap(profile.skills, profile.targetRole, profile.targetCompany);
  const cache = new Map();
  const cached = (key, fn) => {
    if (!cache.has(key)) cache.set(key, Promise.resolve().then(fn));
    return cache.get(key);
  };
  const rawRoadmap = () => cached("rawRoadmap", () => User.findById(owner).select("roadmap roadmapGeneratedAt").lean());
  const assessments = () => cached("assessments", async () => {
    const records = await Interview.find({ user: owner, status: "completed", "questions.evaluation": { $gt: "" } })
      .select("role type difficulty status feedback.overall feedback.strengths feedback.weaknesses overallScore updatedAt rubricVersion config.jobFingerprint config.mode config.adaptive config.language config.opening company report.plan report.topics.name report.topics.score report.repeated questions.topic questions.review.missing questions.question questions.score questions.evaluation")
      .sort({ updatedAt: -1 }).limit(rules.recentInterviews).lean();
    return assessInterviews(records, question);
  });
  const roadmap = () => cached("roadmap", async () => {
    const [row, evidence] = await Promise.all([rawRoadmap(), assessments()]);
    return { ...roadmapFacts(row?.roadmap, profile, evidence, memories, question), generatedAt: row?.roadmapGeneratedAt };
  });
  const readers = {
    assessments, roadmap,
    portfolio: () => cached("portfolio", () => portfolioEvidence(owner, question)),
    compareOpenings: ({ first, second }) => cached("pair:" + first + ":" + second, () => compareOpenings(first, second, profile)),
    activity: () => cached("activity", async () => {
      const now = Date.now();
      const range = { owner, completedAt: { $gte: new Date(now - 30 * day) } };
      const [pending, recent, counts, plan] = await Promise.all([
        Task.find({ owner, completedAt: null }).select("title due createdAt").sort({ createdAt: 1 }).limit(12).lean(),
        Task.find(range).select("title completedAt").sort({ completedAt: -1 }).limit(5).lean(),
        Promise.all([1, 7, 30].map(n => Task.countDocuments({ owner, completedAt: { $gte: new Date(now - n * day) } }))),
        roadmap(),
      ]);
      return { source: "ForgeAI learning tasks and dated roadmap completions", asOf: new Date(now),
        windows: [1, 7, 30].map((days, i) => ({ days, roadmapTasks: plan.completedWithinDays?.[days] || 0, learningTasks: counts[i] })),
        undatedRoadmapCompletions: plan.completionsWithoutDate || 0, pending, recent };
    }),
    resume: () => cached("resume", async () => {
      const row = await User.findById(owner).select("resumeUploadedAt resumeAnalyzedAt resumeAnalysis").lean();
      const a = json(row?.resumeAnalysis);
      return { source: "Saved resume analysis", uploadedAt: row?.resumeUploadedAt, analyzedAt: a ? row.resumeAnalyzedAt : null,
        analysis: a ? { skills: safeList(a.topSkills), experienceLevel: privacy(a.experienceLevel),
          strengths: safeList(a.strengths), improvements: safeList(a.improvements), missingSkills: safeList(a.missingSkills) } : null };
    }),
    resources: () => cached("resources", async () => {
      const row = await User.findById(owner).select("recommendations recommendationsGeneratedAt").lean();
      const a = json(row?.recommendations);
      return { source: "Previously generated suggestions", at: row?.recommendationsGeneratedAt,
        suggestedProjects: (Array.isArray(a?.projects) ? a.projects : []).slice(0, 4).map(p => ({ title: clean(p.title), skills: list(p.techStack) })),
        suggestedCourses: (Array.isArray(a?.courses) ? a.courses : []).slice(0, 5).map(p => ({ title: clean(p.title), platform: clean(p.platform), skills: list(p.skillsCovered) })) };
    }),
    tracker: () => cached("tracker", async () => ({
      source: "Your application tracker", entries: (await Entry.find({ owner }).select("job.title job.company status interviewAt remindAt updatedAt")
        .sort({ updatedAt: -1 }).limit(8).lean()).map(e => ({
          title: clean(e.job?.title), company: clean(e.job?.company), status: e.status, interviewAt: e.interviewAt, remindAt: e.remindAt, at: e.updatedAt,
        })),
    })),
    history: () => cached("history", async () => {
      const filter = { owner, summary: { $gt: "" }, ...(conversationId ? { _id: { $ne: conversationId } } : {}) };
      const search = terms(question).slice(0, 8).join(" ");
      const select = "title summary updatedAt turns.proposals.label turns.proposals.status turns.proposals.decidedAt";
      const hits = search ? await Conversation.find({ ...filter, $text: { $search: search } }).select(select).sort({ score: { $meta: "textScore" } }).limit(2).lean() : [];
      const rows = hits.length ? hits : await Conversation.find(filter).select(select).sort({ updatedAt: -1 }).limit(1).lean();
      return { source: "Earlier discussions (historical only)", discussions: rows.map(r => ({
        title: r.title, at: r.updatedAt,
        decisions: r.turns.flatMap(t => t.proposals || []).filter(p => p.decidedAt).slice(-4)
          .map(p => ({ label: p.label, status: p.status, at: p.decidedAt })),
        summary: r.summary,
      })) };
    }),
    reviewOpening: ({ reference }) => cached("opening:" + reference, () => reviewOpening(reference, profile)),
    jobs: (args = {}) => {
      const linked = question.match(/\bopening\s+([\w-]+\/\d{1,15})\b/i)?.[1]
        || messageLinks(question).find(url => url.startsWith("https://"));
      if (linked && Object.keys(args).length === 0) return readers.reviewOpening({ reference: linked }).catch(() => ({
        source: "PathForge employer boards", available: false, total: 0, jobs: [],
        message: "This opening could not be confirmed in the current employer catalog.",
      }));
      const filters = { role: profile.targetRole, sort: "Profile match",
        type: /intern/i.test(question) ? "Internship" : "", remote: /\bremote\b/i.test(question),
        lowRisk: /low[- ]risk/i.test(question), ...args };
      return cached("jobs:" + JSON.stringify(filters), () => matchingJobs(profile, filters));
    },
  };
  return { owner, profile, gap, memories, rawRoadmap, readers };
}

async function dashboard(owner) {
  const ctx = await createContext(owner);
  const [roadmap, assessments, activity] = await Promise.all([ctx.readers.roadmap(), ctx.readers.assessments(), ctx.readers.activity()]);
  await raiseReminders(owner);
  const [insights, reminders] = await Promise.all([
    currentInsights(ctx, roadmap, assessments),
    Task.find({ owner, completedAt: null, reminderRaisedAt: { $ne: null }, reminderDismissedAt: null })
      .select("title due").sort({ due: 1 }).limit(8).lean(),
  ]);
  return { profile: ctx.profile, gap: ctx.gap, roadmap, assessments, tasks: activity.pending, memories: ctx.memories, insights, reminders };
}
module.exports = { createContext, dashboard };
