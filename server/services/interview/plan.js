const { requireThat } = require("../forgeai/errors");

const levels = ["Beginner", "Intermediate", "Advanced"];
const tracks = {
  Technical: ["Role fundamentals", "Implementation", "Debugging", "Trade-offs"],
  Coding: ["Algorithms", "Data structures", "Complexity"],
  HR: ["Teamwork", "Conflict resolution", "Career goals", "Leadership", "Salary expectations"],
  Resume: ["Experience", "Responsibilities", "Achievements", "Technology choices"],
  Project: ["Architecture", "Personal contribution", "Deployment", "Design decisions"],
  "System Design": ["Requirements", "API and data model", "Scaling", "Reliability", "Trade-offs"],
  Company: ["Role expectations", "Applied skills", "Collaboration"],
  Communication: ["Clarity", "Audience awareness", "Structure", "Explaining a decision"],
  Job: ["Job requirements", "Practical application", "Responsibilities"],
  Placement: ["Aptitude", "Coding", "Technical", "Project", "HR"],
};
const technical = {
  correctness: 30,
  understanding: 20,
  completeness: 15,
  application: 15,
  reasoning: 10,
  clarity: 10,
};
const rubrics = {
  Technical: technical,
  Resume: { relevance: 25, application: 30, reasoning: 20, structure: 15, clarity: 10 },
  Project: { application: 30, reasoning: 25, understanding: 20, completeness: 15, clarity: 10 },
  HR: { relevance: 30, structure: 30, clarity: 25, reasoning: 15 },
  Communication: { clarity: 35, structure: 25, relevance: 25, vocabulary: 15 },
  Coding: { codeCorrectness: 40, efficiency: 20, problemSolving: 25, reasoning: 15 },
  "System Design": { reasoning: 30, application: 25, completeness: 20, understanding: 15, clarity: 10 },
  Aptitude: { correctness: 45, reasoning: 40, clarity: 15 },
  Company: technical,
  Job: technical,
};
const rubricVersion = "forge-1";
function bounded(value, max, label, required = false) {
  requireThat(
    typeof value === "string" && value.length <= max && (!required || value.trim()),
    400,
    "Check " + label + ".",
  );
  return value.trim();
}
function configuration(body) {
  const type = body.type || body.interviewType || "Technical";
  const mode = body.mode ?? "real";
  const count = body.count ?? 5;
  const minutes = body.minutes ?? 20;
  const difficulty = body.difficulty ?? "Intermediate";
  requireThat(
    typeof type === "string" && (type === "Behavioral" || Object.hasOwn(tracks, type)),
    400,
    "Choose an interview type.",
  );
  requireThat(
    levels.includes(difficulty) && ["real", "practice"].includes(mode),
    400,
    "Check the difficulty and mode.",
  );
  requireThat(
    Number.isInteger(count) && count >= (type === "Placement" ? 5 : 1) && count <= 12,
    400,
    "Choose 1–12 primary questions, or at least five for placement.",
  );
  requireThat(
    Number.isInteger(minutes) && ((minutes >= 3 && minutes <= 120) || (mode === "practice" && minutes === 0)),
    400,
    "Choose 3–120 minutes, or unlimited practice.",
  );
  requireThat(["text", "voice"].includes(body.interaction ?? "text"), 400, "Choose text or voice.");
  for (const key of ["useResume", "weakFocus", "adaptive", "useJob"]) {
    requireThat(body[key] === undefined || typeof body[key] === "boolean", 400, "Check interview options.");
  }
  const topics = body.topics ?? [];
  requireThat(Array.isArray(topics) && topics.length <= 12, 400, "Choose up to 12 topics.");
  return {
    role: bounded(body.role, 120, "target role", true),
    company: bounded(body.company ?? "", 120, "company", type === "Company"),
    type: type === "Behavioral" ? "HR" : type,
    difficulty,
    mode,
    count,
    minutes,
    interaction: body.interaction ?? "text",
    experience: bounded(body.experience ?? "", 80, "experience"),
    language: bounded(body.language ?? "English", 60, "language", true),
    topics: [...new Set(topics.map((t) => bounded(t, 100, "topic", true)))],
    useResume: body.useResume === true || type === "Resume",
    weakFocus: body.weakFocus === true,
    adaptive: body.adaptive !== false,
    useJob: body.useJob === true || type === "Job",
    opening: bounded(body.opening ?? "", 100, "opening"),
  };
}
function unique(values) {
  const seen = new Set();
  return values.filter(
    (v) => typeof v === "string" && v.trim() && !seen.has(v.toLowerCase()) && seen.add(v.toLowerCase()),
  );
}
function makePlan(c, ctx) {
  const preferred = unique([...c.topics, ...(c.weakFocus ? ctx.weakTopics : []), ...(ctx.job?.skills || [])]);
  const topics = unique([
    ...preferred,
    ...(c.type === "Technical" ? ctx.skills.slice(0, 2) : []),
    ...tracks[c.type],
  ]);
  const schedule = Array.from({ length: c.count }, (_, i) => {
    const round = c.type === "Placement" ? tracks.Placement[Math.floor((i * 5) / c.count)] : c.type;
    const topic =
      c.type === "Placement"
        ? round === "Technical"
          ? preferred[0] || "Role fundamentals"
          : round
        : topics[i % topics.length];
    return { round, topic };
  });
  const index = levels.indexOf(c.difficulty);
  return {
    objective: c.role + " · " + c.type,
    schedule,
    maxDepth: 1,
    competencies: Object.fromEntries(
      unique(schedule.map((s) => s.round)).map((round) => [round, rubrics[round]]),
    ),
    priorities: preferred,
    weakAreas: c.weakFocus ? ctx.weakTopics : [],
    coverage: unique(schedule.map((s) => s.topic)),
    primaryLimit: c.count,
    durationMinutes: c.minutes,
    maxFollowups: Math.min(4, Math.ceil(c.count / 2)),
    secondsPerPrimary: c.minutes ? Math.floor((c.minutes * 60) / c.count) : null,
    minLevel: c.adaptive ? levels[Math.max(0, index - 1)] : c.difficulty,
    maxLevel: c.adaptive ? levels[Math.min(2, index + 1)] : c.difficulty,
    rubricVersion,
  };
}
function nextLevel(session, q, score) {
  const current = levels.indexOf(q.difficulty);
  const change = score == null ? 0 : score >= 80 ? 1 : score < 45 ? -1 : 0;
  return levels[
    Math.min(
      levels.indexOf(session.plan.maxLevel),
      Math.max(levels.indexOf(session.plan.minLevel), current + change),
    )
  ];
}
function comparisonKey(row) {
  return JSON.stringify([
    row.role?.trim().toLowerCase(),
    row.type,
    row.difficulty,
    row.rubricVersion,
    row.config?.mode,
    row.config?.adaptive,
    row.config?.language?.toLowerCase(),
    row.config?.jobFingerprint,
    ["Company", "Job"].includes(row.type) ? [row.config?.opening, row.company?.toLowerCase()] : null,
  ]);
}
function weighted(scores, weights) {
  const assessed = Object.entries(weights).filter(([key]) => Number.isFinite(scores[key]));
  return assessed.length
    ? Math.round(
        assessed.reduce((s, [k, w]) => s + scores[k] * w, 0) / assessed.reduce((s, [, w]) => s + w, 0),
      )
    : null;
}
module.exports = {
  levels,
  tracks,
  rubrics,
  rubricVersion,
  configuration,
  bounded,
  unique,
  makePlan,
  nextLevel,
  weighted,
  comparisonKey,
};
