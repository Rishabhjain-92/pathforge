const { comparisonKey } = require("./plan");
const Interview = require("../../models/MockInterview");
const { requireThat } = require("../forgeai/errors");

async function analytics(owner, filters) {
  const query = { user: owner, status: "completed" };
  for (const [input, key] of Object.entries({
    type: "type",
    role: "role",
    difficulty: "difficulty",
    mode: "config.mode",
    topic: "report.topics.name",
  })) {
    if (!filters[input]) continue;
    requireThat(
      typeof filters[input] === "string" && filters[input].length <= 120,
      400,
      "Invalid analytics filter.",
    );
    query[key] = filters[input];
  }
  for (const field of ["from", "to"])
    if (filters[field]) {
      requireThat(
        typeof filters[field] === "string" &&
          /^\d{4}-\d{2}-\d{2}$/.test(filters[field]) &&
          Number.isFinite(Date.parse(filters[field])),
        400,
        "Invalid date filter.",
      );
      query.createdAt ||= {};
      query.createdAt[field === "from" ? "$gte" : "$lt"] = new Date(
        Date.parse(filters[field]) + (field === "to" ? 86400000 : 0),
      );
    }
  const result = {
    completed: 0,
    durationMs: 0,
    timedSessions: 0,
    latest: null,
    highest: null,
    average: null,
    comparable: 0,
    cohort: null,
    trend: [],
    topics: [],
    distribution: {},
    frequent: [],
  };
  let cohort,
    sum = 0;
  const topics = new Map(),
    misses = new Map();
  const cursor = Interview.find(query)
    .select(
      "role company type difficulty config.jobFingerprint config.mode config.adaptive config.opening config.language rubricVersion overallScore report.durationMs report.topics.name report.topics.score report.weaknesses feedback.overall createdAt",
    )
    .sort({ createdAt: -1 })
    .lean()
    .cursor();
  for await (const r of cursor) {
    result.completed++;
    result.distribution[r.type] = (result.distribution[r.type] || 0) + 1;
    if (Number.isFinite(r.report?.durationMs)) {
      result.timedSessions++;
      result.durationMs += r.report.durationMs;
    }
    if (!Number.isFinite(r.overallScore) || !r.feedback?.overall) continue;
    const group = comparisonKey(r);
    if (!cohort) {
      cohort = group;
      result.latest = r.overallScore;
      result.cohort = [r.role, r.type, r.difficulty, r.config?.mode || "legacy"].join(" · ");
    }
    if (cohort !== group) continue;
    result.comparable++;
    sum += r.overallScore;
    result.highest = Math.max(result.highest ?? 0, r.overallScore);
    if (result.trend.length < 20) result.trend.push({ at: r.createdAt, score: r.overallScore });
    for (const row of r.report?.topics || []) {
      if (!Number.isFinite(row.score)) continue;
      const entry = topics.get(row.name) || { name: row.name, total: 0, count: 0, trend: [] };
      entry.total += row.score;
      entry.count++;
      if (entry.trend.length < 10) entry.trend.push({ at: r.createdAt, score: row.score });
      topics.set(row.name, entry);
    }
    for (const v of new Set(r.report?.weaknesses || [])) misses.set(v, (misses.get(v) || 0) + 1);
  }
  result.average = result.comparable ? Math.round(sum / result.comparable) : null;
  result.trend.reverse();
  result.topics = [...topics.values()]
    .map((t) => ({
      name: t.name,
      score: Math.round(t.total / t.count),
      count: t.count,
      trend: t.trend.reverse(),
    }))
    .sort((a, b) => b.score - a.score);
  result.frequent = [...misses]
    .filter(([, n]) => n > 1)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([concept, count]) => ({ concept, count }));
  return result;
}
module.exports = { analytics };
