const { comparisonKey } = require("../interview/plan");
const rules = require("../../config/forgeAI.json");
const { skillsIn } = require("../opportunities/assessment");
const { roleGap } = require("../roleGap");
const day = 86400000;
const clean = (value, limit = 160) => typeof value === "string" ? value.trim().slice(0, limit) : "";
const list = (value, limit = 5) => Array.isArray(value) ? value.map(item => clean(item)).filter(Boolean).slice(0, limit) : [];
const words = text => [...new Set(text.toLowerCase().match(/[a-z0-9+#.]{3,}/g) || [])];
const stop = new Set("what should could learn next about with your have from this that would which skills please recommend want need study".split(" "));
const terms = text => words(text).filter(word => !stop.has(word));
function json(text) {
  try { return JSON.parse(text); } catch { return null; }
}
function assessInterviews(records, query) {
  const focus = terms(query);
  const sessions = records.map(row => {
    const graded = (row.questions || []).filter(q => q.evaluation && Number.isFinite(q.score) && q.score >= 0 && q.score <= 100);
    const scorecard = Boolean(row.feedback?.overall && graded.length);
    return {
      role: clean(row.role), type: row.type, difficulty: row.difficulty, at: row.updatedAt, status: row.status,
      overall: scorecard && Number.isFinite(row.overallScore) ? row.overallScore : null,
      criteria: comparisonKey(row),
      topics: row.report?.topics?.slice(0,5), repeated: row.report?.repeated?.slice(0,4),
      nextPractice: row.report?.plan && { type: row.report.plan.retakeType, topics: row.report.plan.topics, date: row.report.plan.retakeDate,
        tasks: row.report.plan.tasks.slice(0,3).map(t => t.title) },
      strengths: scorecard ? list(row.feedback.strengths, 3) : [],
      weaknesses: scorecard ? list(row.feedback.weaknesses, 3) : [],
      graded: graded.map(q => ({ topic: clean(q.topic || q.question), missed: list(q.review?.missing, 3), score: q.score })),
    };
  }).filter(s => s.graded.length);
  const examples = sessions.flatMap(s => s.graded.map(q => ({ ...q, at: s.at })));
  const relevant = (a, b) => focus.filter(w => b.topic.toLowerCase().includes(w)).length - focus.filter(w => a.topic.toLowerCase().includes(w)).length;
  const lowerScores = examples.filter(q => q.score < rules.weakAnswerBelow);
  const mentions = new Map();
  for (const q of lowerScores) {
    for (const skill of skillsIn(q.topic)) mentions.set(skill, (mentions.get(skill) || 0) + 1);
  }
  const recurring = [...mentions].filter(([, count]) => count > 1).sort((a, b) => b[1] - a[1]);
  const latest = sessions.find(s => s.overall !== null);
  const prior = latest && sessions.slice(sessions.indexOf(latest) + 1).find(s =>
    s.overall !== null && s.role === latest.role && s.type === latest.type && s.difficulty === latest.difficulty && s.criteria === latest.criteria);
  return {
    source: "Evaluated mock interview answers", reviewedSessions: sessions.length,
    recent: sessions.slice(0, 4).map(({ graded, criteria, ...s }) => ({ ...s, evaluatedAnswers: graded.length })),
    needsPractice: lowerScores.sort(relevant).slice(0, 4),
    relatedAnswers: [...examples].sort(relevant).slice(0, 3),
    repeatedQuestionTopics: recurring.slice(0, 4).map(([topic, count]) => ({ topic, lowerScoringQuestions: count })),
    comparableScoreChange: prior ? { role: latest.role, previous: prior.overall, latest: latest.overall,
      points: latest.overall - prior.overall, since: prior.at, at: latest.at } : null,
  };
}

function roadmapFacts(raw, profile, assessments, memories, query, now = Date.now()) {
  const plan = json(raw);
  const valid = Array.isArray(plan?.months) && plan.months.every(m =>
    Array.isArray(m?.tasks) && m.tasks.every(t => t && typeof t.task === "string"));
  if (!valid) return { source: "Saved roadmap", available: false };
  const rows = plan.months.flatMap((month, m) => (month.tasks || []).map((t, i) => ({
    month: m + 1, index: i + 1, week: t.weekNumber || null, task: clean(t.task, 240),
    category: clean(t.category), difficulty: clean(t.difficulty), done: t.completed === true,
    completedAt: t.completed === true ? t.completedAt || null : null,
  })));
  const open = rows.filter(t => !t.done);
  const done = rows.filter(t => t.done);
  const current = open[0]?.month;
  const currentMonth = plan.months[current - 1];
  const candidates = open.filter(t => t.month === current);
  const firstWeek = Math.min(...candidates.map(t => t.week || t.index));
  const gaps = roleGap(profile.skills, profile.targetRole, profile.targetCompany)?.missing || [];
  const weakTopics = (assessments?.needsPractice || []).map(t => t.topic.toLowerCase()).join(" ");
  const minutes = Number(memories.find(m => m.kind === "studyMinutes")?.value);
  const deadline = Date.parse(memories.find(m => m.kind === "deadline")?.value);
  const imminent = deadline >= now && deadline - now <= rules.deadlineWindowDays * day;
  function prioritize(t) {
    const reasons = [];
    let score = 0;
    function add(test, key, reason) {
      if (test) { score += rules.priority[key]; reasons.push(reason); }
    }
    const topic = (t.task + " " + t.category).toLowerCase();
    add((t.week || t.index) === firstWeek, "currentWeek", "Earliest pending week");
    add(gaps.some(s => topic.includes(s.toLowerCase())), "roleGap", "Addresses a role requirement absent from the profile");
    add(terms(topic).some(w => weakTopics.includes(w) && !["learning", "interview", "project", "practice", "build"].includes(w)), "assessedGap", "Overlaps a lower-scoring interview question");
    add(minutes > 0 && minutes <= 30 && t.difficulty === "easy", "shortSession", "Fits a shorter study session");
    add(imminent && t.category === "Interview", "nearDeadlineInterview", "Interview preparation near your career deadline");
    return { ...t, score, reasons };
  }
  const focus = terms(query);
  const related = rows.filter(t => focus.some(w => (t.task + " " + t.category).toLowerCase().includes(w)));
  const categories = Object.fromEntries([...new Set(rows.map(t => t.category).filter(Boolean))].map(c => {
    const category = rows.filter(t => t.category === c);
    return [c, { total: category.length, completed: category.filter(t => t.done).length }];
  }));
  return {
    source: "Saved roadmap task checkboxes", available: true, title: clean(plan.title),
    total: rows.length, completed: done.length, percent: rows.length ? Math.round(100 * done.length / rows.length) : null,
    completedMonths: plan.months.filter(m => m.tasks?.length && m.tasks.every(t => t.completed === true)).length,
    currentMonth: current || null, milestone: clean(currentMonth?.milestone), categories,
    priorities: candidates.map(prioritize).sort((a, b) => b.score - a.score || a.index - b.index).slice(0, 4),
    related: related.slice(0, 6), relatedCount: related.length,
    projects: rows.filter(t => t.category === "Project").slice(0, 6),
    recentCompletions: done.filter(t => t.completedAt).sort((a,b) => Date.parse(b.completedAt) - Date.parse(a.completedAt)).slice(0, 5),
    completedWithinDays: Object.fromEntries([1, 7, 30].map(n => [n, done.filter(t => Date.parse(t.completedAt) >= now - n * day).length])),
    completionsWithoutDate: done.filter(t => !t.completedAt).length,
  };
}

function intents(text) {
  const want = new Set();
  const add = (...keys) => keys.forEach(k => want.add(k));
  if (/\b(job[s]?|internships?|opportunit(y|ies)|eligible|openings?|apply|applying|applications?)\b/i.test(text)) add("jobs", "assessments", "resume", "roadmap", "tracker");
  if (/progress|analytics|weak|strong|assessment|interview|improv|revis|ready|readiness/i.test(text)) add("assessments", "roadmap", "activity");
  if (/resume|project|portfolio|certificat/i.test(text)) add("resume", "roadmap", "resources");
  if (/portfolio|project|intern|job|opening|readiness|apply/i.test(text)) add("portfolio");
  if (/course|resource|tutorial|book/i.test(text)) add("resources");
  if (/plan|roadmap|next|priorit|learn|should|focus|study|task|deadline|remind/i.test(text)) add("roadmap", "activity", "assessments");
  if (!want.size) add("assessments"); // Calibrate explanations to recorded experience.
  return [...want];
}
module.exports = { assessInterviews, roadmapFacts, intents, json, clean, list, terms, day };
