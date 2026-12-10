const User = require("../../models/User");
const Interview = require("../../models/MockInterview");
const { Memory, Project, Task } = require("../../models/ForgeAI");
const { opening } = require("../forgeai/openings");
const { boards, readBoard, plainText } = require("../opportunities/boards");
const { profileMatch, skillsIn } = require("../opportunities/assessment");
const { roadmapFacts, clean, list, json, terms } = require("../forgeai/intelligence");
const { requireThat } = require("../forgeai/errors");
const { unique, bounded } = require("./plan");

const privateText = (s, n) =>
  clean(s, n * 2)
    .replace(/\S+@\S+\.\S+|https?:\/\/\S+|(?:\+?\d[ ().-]*){9,}/gi, "[redacted]")
    .slice(0, n);
function resumeExcerpt(text, config) {
  if (!text) return "";
  const keywords = terms(
    [
      config.role,
      ...(config.topics || []),
      "project internship experience certification responsibility",
    ].join(" "),
  );
  const lines = text
    .slice(0, 50000)
    .split(/\n+|(?<=[.!?])\s+/)
    .map((line) => line.trim())
    .filter(Boolean);
  const ranked = lines
    .map((line, index) => {
      const nearby = [lines[index - 1] || "", line].join(" ").toLowerCase();
      return { line, index, rank: keywords.filter((word) => nearby.includes(word)).length };
    })
    .sort((a, b) => b.rank - a.rank || a.index - b.index);
  const chosen = [];
  let remaining = 2000;
  for (const item of ranked) {
    const excerpt = privateText(item.line, Math.min(420, remaining));
    if (excerpt) {
      chosen.push({ index: item.index, excerpt });
      remaining -= excerpt.length + 1;
    }
    if (remaining < 40) break;
  }
  return chosen
    .sort((a, b) => a.index - b.index)
    .map((item) => item.excerpt)
    .join("\n");
}
const recentFields =
  "role type difficulty status config.mode rubricVersion overallScore feedback.overall questions.question questions.topic questions.problem questions.score questions.evaluation questions.review.missing questions.review.incorrect updatedAt";
async function jobEvidence(key, description, skills) {
  requireThat(key || description?.trim(), 422, "Choose an opening or paste its job description.");
  let job;
  if (key) {
    job = await opening(key);
    const board = boards.find((b) => b.id === job.board);
    let post;
    try {
      post = await readBoard(board, job.id);
    } catch {
      requireThat(
        false,
        503,
        "Cannot retrieve the employer description. Retry or paste the description in setup.",
      );
    }
    requireThat(
      String(post.id) === String(job.id) && !(Date.parse(post.application_deadline) <= Date.now()),
      409,
      "This opening has closed.",
    );
    description = plainText(post.content);
  }
  requireThat(description?.trim(), 422, "Enter the job description or select an opening with a description.");
  const required = unique([...(job?.skills || []), ...skillsIn(description)]).slice(0, 20);
  return {
    key,
    title: clean(job?.title, 120),
    company: clean(job?.company, 120),
    employment: job?.type,
    experience: job?.experience,
    source: key ? "Employer posting" : "User-supplied description",
    description: privateText(description, 3500),
    requirements: plainText(description)
      .split(/(?:\n+|(?<=[.!?])\s+)/)
      .map((s) => s.trim())
      .filter(
        (s) =>
          s.length >= 20 &&
          /responsib|develop|build|maintain|design|experience|knowledge|proficien|requir|qualif/i.test(s),
      )
      .slice(0, 6)
      .map((s) => privateText(s, 280)),
    skills: required,
    ...profileMatch({ skills: required }, { skills }),
  };
}
async function context(owner, config = {}, description = "") {
  const resume = config.useResume || config.type === "Resume";
  const projects = ["Project", "Placement", "Resume"].includes(config.type);
  const [user, history, memories, portfolio, upcoming] = await Promise.all([
    User.findById(owner)
      .select(
        "targetRole targetCompany degree experienceYears graduationYear timeline skills roadmap recommendations" +
          (resume ? " resumeText" : ""),
      )
      .lean(),
    Interview.find({ user: owner, status: "completed" })
      .select(recentFields)
      .sort({ updatedAt: -1 })
      .limit(10)
      .lean(),
    Memory.find({ owner, kind: { $in: ["studyMinutes", "deadline", "preference", "decision"] } })
      .select("kind value")
      .sort({ updatedAt: -1 })
      .limit(12)
      .lean(),
    projects
      ? Project.find({ owner }).select("title contribution").sort({ updatedAt: -1 }).limit(4).lean()
      : [],
    !config.type
      ? Task.find({
          owner,
          completedAt: null,
          due: { $gte: new Date(new Date().setUTCHours(0, 0, 0, 0)) },
          title: /^Interview practice ·/,
        })
          .select("title due")
          .sort({ due: 1 })
          .limit(6)
          .lean()
      : [],
  ]);
  requireThat(user, 404, "Profile unavailable.");
  const skills = list(user.skills, 30);
  const targetRole = config.role || user.targetRole;
  const matchedHistory = history.filter(
    (h) => !targetRole || h.role?.toLowerCase() === targetRole.toLowerCase(),
  );
  const graded = matchedHistory.flatMap((h) =>
    h.questions.filter((q) => q.evaluation && Number.isFinite(q.score)),
  );
  const weakTopics = unique(
    graded
      .filter((q) => q.score < 65)
      .flatMap((q) => [...(q.review?.missing || []), q.topic, ...skillsIn(q.question)]),
  )
    .map((v) => v.slice(0, 100))
    .slice(0, 8);
  const missed = unique(
    graded.flatMap((q) => [...(q.review?.missing || []), ...(q.review?.incorrect || [])]),
  ).slice(0, 24);
  const latest = matchedHistory.find((h) => Number.isFinite(h.overallScore) && h.feedback?.overall);
  const recommendedDifficulty =
    latest?.difficulty ||
    (user.experienceYears == null
      ? "Intermediate"
      : user.experienceYears < 2
        ? "Beginner"
        : user.experienceYears > 5
          ? "Advanced"
          : "Intermediate");
  const roadmap = roadmapFacts(
    user.roadmap,
    { skills, targetRole: config.role || user.targetRole, targetCompany: user.targetCompany },
    { needsPractice: weakTopics.map((topic) => ({ topic })) },
    memories,
    [...(config.topics || []), ...weakTopics].join(" "),
  );
  const job = config.useJob
    ? await jobEvidence(config.opening, bounded(description, 8000, "job description"), skills)
    : null;
  const limits = [];
  if (config.type === "Company" && !job)
    limits.push("Company practice uses your target role. No verified employer requirements were supplied.");
  if (!graded.length) limits.push("No previous scored answers for this role.");
  if (!roadmap.available) limits.push("No saved roadmap.");
  if (resume && !user.resumeText)
    limits.push("No readable resume. The interviewer will ask you to describe your experience.");
  if (projects && !portfolio.length)
    limits.push("No saved portfolio projects. You can introduce one during the interview.");
  const courses = json(user.recommendations)?.courses;
  return {
    role: user.targetRole,
    company: user.targetCompany,
    experience: user.experienceYears == null ? "" : user.experienceYears + " years",
    timelineMonths: user.timeline,
    education: [user.degree, user.graduationYear].filter(Boolean).join(" · "),
    skills,
    weakTopics,
    missed,
    recommendedDifficulty,
    previousProblems: unique(graded.map((q) => q.problem)).slice(0, 24),
    previousQuestions: graded.slice(0, 8).map((q) => clean(q.question, 200)),
    strong: unique(graded.filter((q) => q.score >= 80).map((q) => q.topic)).slice(0, 5),
    roadmap: {
      percent: roadmap.percent,
      pending: roadmap.priorities?.map((t) => t.task),
      completed: roadmap.recentCompletions?.map((t) => t.task),
      recentCounts: roadmap.completedWithinDays,
      related: roadmap.related?.map((t) => t.task),
    },
    resume: resume ? resumeExcerpt(user.resumeText, config) : "",
    projects: portfolio.map((p) => ({
      title: clean(p.title),
      contribution: privateText(p.contribution, 500),
    })),
    job,
    limits,
    upcoming,
    resources: Array.isArray(courses)
      ? courses.slice(0, 10).map((c) => ({ title: clean(c.title), skills: list(c.skillsCovered) }))
      : [],
    preferences: memories
      .filter((m) => ["preference", "decision"].includes(m.kind))
      .map((m) => clean(m.value, 150))
      .slice(0, 3),
    studyMinutes: Number(memories.find((m) => m.kind === "studyMinutes")?.value) || null,
    deadline: memories.find((m) => m.kind === "deadline")?.value,
  };
}
module.exports = { context, jobEvidence };
