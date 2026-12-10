const { unique, tracks } = require("./plan");
const { skillsIn } = require("../opportunities/assessment");
const { day, terms } = require("../forgeai/intelligence");
const mean = (xs) => {
  const nums = xs.filter(Number.isFinite);
  return nums.length ? Math.round(nums.reduce((a, b) => a + b, 0) / nums.length) : null;
};
function grouped(rows, key) {
  const groups = new Map();
  for (const row of rows) {
    const name = row[key];
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(row);
  }
  return groups;
}
function learningResources(resources, topic, concepts) {
  const keywords = terms([topic, ...concepts].join(" "));
  return unique(
    resources
      .filter((c) => keywords.some((k) => [c.title, ...c.skills].join(" ").toLowerCase().includes(k)))
      .map((c) => c.title),
  ).slice(0, 3);
}
function breakdown(rows, key, resources) {
  return [...grouped(rows, key)].map(([name, qs]) => {
    const strengths = unique(qs.flatMap((q) => q.review?.correct || []));
    const weaknesses = unique(
      qs.flatMap((q) => [...(q.review?.missing || []), ...(q.review?.incorrect || [])]),
    );
    return {
      name,
      count: qs.length,
      answered: qs.filter((q) => q.answeredAt && !q.skipped).length,
      difficulty: unique(qs.map((q) => q.difficulty)),
      score: mean(qs.map((q) => q.score)),
      strengths,
      weaknesses,
      exercises: unique(qs.map((q) => q.review?.recommendation)),
      revision: unique(qs.flatMap((q) => q.review?.revision || [])),
      resources: learningResources(resources, name, weaknesses),
    };
  });
}
function buildReport(s, now = new Date()) {
  const qs = s.questions;
  const answered = qs.filter((q) => q.answeredAt && !q.skipped);
  const ctx = s.context || {};
  const topics = breakdown(qs, "topic", ctx.resources || []);
  const rounds = breakdown(qs, "round", []);
  const strengths = unique(topics.flatMap((t) => t.strengths)).slice(0, 8);
  const weaknesses = unique(topics.flatMap((t) => t.weaknesses)).slice(0, 8);
  const priorities = [...topics]
    .sort((a, b) => (a.score ?? 101) - (b.score ?? 101))
    .filter((t) => t.answered && (t.revision.length || t.weaknesses.length));
  const minutes = Math.min(45, Math.max(1, ctx.studyMinutes || 25));
  const deadline = Date.parse(ctx.deadline);
  const onDay = (offset) =>
    new Date(
      Math.max(
        +now,
        Math.min(+now + offset * day, Number.isFinite(deadline) && deadline >= +now ? deadline : Infinity),
      ),
    )
      .toISOString()
      .slice(0, 10);
  const tasks = priorities.slice(0, 5).map((t, i) => ({
    topic: t.name,
    title: (t.exercises[0] || "Practise " + (t.revision[0] || t.weaknesses[0])).slice(0, 220),
    activity: t.name,
    due: onDay(i + 1),
    minutes,
    resources: t.resources,
    assessment: t.name,
  }));
  const dimensions = {};
  for (const key of unique(answered.flatMap((q) => Object.keys(q.review?.dimensions || {})))) {
    dimensions[key] = mean(answered.map((q) => q.review?.dimensions[key]?.score));
  }
  const score = mean(
    [...grouped(answered, "primary").values()].map((group) => mean(group.map((q) => q.score))),
  );
  const missed = new Set((ctx.missed || []).map((v) => v.toLowerCase()));
  const skipped = qs.filter((q) => q.skipped).length;
  const lowestRound = rounds.filter((t) => t.score != null).sort((a, b) => a.score - b.score)[0];
  const retakeType =
    s.type === "Placement" && Object.hasOwn(tracks, lowestRound?.name) ? lowestRound.name : s.type;
  const report = {
    score,
    answered: answered.length,
    skipped,
    unanswered: qs.length - answered.length - skipped,
    durationMs: s.elapsedMs,
    topics,
    rounds,
    dimensions,
    strengths,
    weaknesses,
    repeated: weaknesses.filter((w) => missed.has(w.toLowerCase())),
    coverage: {
      planned: unique(s.plan.schedule.map((x) => x.topic)),
      assessed: topics.filter((t) => t.score != null).map((t) => t.name),
    },
    job: ctx.job && {
      title: ctx.job.title,
      source: ctx.job.source,
      description: ctx.job.description,
      matched: ctx.job.matched,
      missing: ctx.job.missing,
      requirements: ctx.job.requirements,
      competencies: ctx.job.skills.map((skill) => {
        const mentions = (text) =>
          text.toLowerCase() === skill.toLowerCase() ||
          skillsIn(text).some((found) => found.toLowerCase() === skill.toLowerCase());
        const assessed = topics.filter((t) => mentions(t.name));
        return {
          skill,
          topics: assessed.map((t) => t.name),
          score: mean(assessed.map((t) => t.score)),
          demonstrated: strengths.filter(mentions),
          needsPractice: weaknesses.filter(mentions),
        };
      }),
    },
    plan: {
      tasks,
      retakeType,
      retakeDate: onDay(Math.max(2, tasks.length + 1)),
      topics: priorities.slice(0, 5).map((t) => t.name),
    },
    summary: answered.length
      ? answered.length +
        " answered across " +
        topics.filter((t) => t.answered).length +
        " topics." +
        (strengths[0] ? " Demonstrated " + strengths[0] + "." : "") +
        (tasks.length ? " Start revision with " + tasks[0].topic + "." : "")
      : "No answers were available for assessment.",
  };
  return {
    report,
    feedback: {
      overall: report.summary,
      strengths,
      weaknesses,
      tips: tasks.map((t) => t.title),
      idealAnswers: qs.map((q) => q.review?.sample || ""),
      ratingBreakdown: {
        technicalKnowledge: dimensions.correctness ?? null,
        communication: dimensions.clarity ?? null,
        problemSolving: dimensions.problemSolving ?? dimensions.reasoning ?? null,
      },
    },
  };
}
module.exports = { mean, buildReport, learningResources };
