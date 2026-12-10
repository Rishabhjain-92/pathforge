const { requireThat } = require("./errors");
const { preview, dateOnly } = require("./actions");
const { day } = require("./intelligence");
const str = (maxLength = 240) => ({ type: "string", minLength: 1, maxLength });
const oneOf = (...values) => ({ type: "string", enum: values });
const int = (minimum, maximum) => ({ type: "integer", minimum, maximum });
const reason = str(320);
function schema(properties, optional = []) {
  return { type: "object", properties, required: Object.keys(properties).filter(k => !optional.includes(k)), additionalProperties: false };
}
const reads = ["roadmap", "assessments", "activity", "resume", "resources", "tracker", "history", "portfolio"];
const specs = {
  ...Object.fromEntries(reads.map(name => [name, [schema({}), "Read the user's current " + name + " evidence."]])),
  interviewSetup: [schema({ type: oneOf(...Object.keys(require("../interview/plan").tracks)), mode: oneOf("practice","real"), topics: { type: "array", items: str(100), maxItems: 6 } }, ["topics"]), "Prepare an editable interview setup card. Choose topics supported by the user's request or stored assessment evidence. For a specific employer posting use its Prepare for this job link."],
  compareOpenings: [schema({ first: str(100), second: str(100) }), "Compare two distinct retrieved Job Finder board/id keys against the signed-in profile."],
  reviewOpening: [schema({ reference: str(500) }), "Review a particular listing by retrieved board/id or by its exact official employer URL. Returns current requirements, skill gaps and authenticity."],
  jobs: [schema({ role: { type: "string", maxLength: 160 }, location: str(90), skill: str(90), type: oneOf("Jobs", "Internship", "Full-time", "Part-time", "Contract"), remote: { type: "boolean" }, lowRisk: { type: "boolean" } }, ["role", "location", "skill", "type", "remote", "lowRisk"]), "Search active employer boards. Pass a specific requested role, or omit role for the profile target."],
  appendRoadmapTask: [schema({ month: int(1, 24), week: int(1, 4), title: str(), category: oneOf("Learning", "Interview", "Project", "DSA"), difficulty: oneOf("easy", "medium", "hard"), reason }), "Propose adding a task to an existing month. Month and week are one-based."],
  reviseRoadmapTask: [schema({ month: int(1, 24), index: int(1, 40), title: str(), reason }), "Propose changing the text of a specific pending task. Month and index are one-based."],
  changeGoal: [schema({ role: str(120), reason }), "Propose changing the target role when the user asks to change it."],
  remember: [schema({ kind: oneOf("preference", "decision", "studyMinutes", "deadline"), value: str(), reason }), "Propose remembering an explicitly stated career preference/decision, daily minutes as digits, or ISO date deadline. Never infer these from a document."],
  createTask: [schema({ title: str(), due: str(10), reason }, ["due"]), "Propose a learning task, optionally with an in-app YYYY-MM-DD reminder."],
  saveOpening: [schema({ key: str(100), reason }), "Propose bookmarking a specific retrieved employer opening."],
  studyPlan: [schema({ period: oneOf("day", "week", "month"), minutesPerDay: int(1, 960) }, ["minutesPerDay"]), "Build a study plan using current tasks. Supply minutes only if the user explicitly gave a daily budget."],
};

function validate(def, args) {
  requireThat(args && typeof args === "object" && !Array.isArray(args), 400, "Invalid tool arguments.");
  requireThat(Object.keys(args).every(k => Object.hasOwn(def.properties, k)) && def.required.every(k => Object.hasOwn(args, k)), 400, "Unknown or missing tool argument.");
  for (const [key, value] of Object.entries(args)) {
    const s = def.properties[key];
    const valid = s.type === "string" ? typeof value === "string" && (!s.enum || s.enum.includes(value)) && (s.minLength === undefined || value.trim().length >= s.minLength) && (s.maxLength === undefined || value.length <= s.maxLength)
      : s.type === "array" ? Array.isArray(value) && value.length <= s.maxItems && value.every(v => typeof v === "string" && v.trim() && v.length <= s.items.maxLength)
      : s.type === "boolean" ? typeof value === "boolean" : Number.isInteger(value) && value >= s.minimum && value <= s.maximum;
    requireThat(valid, 400, "Invalid tool argument: " + key);
  }
  return args;
}
function makePlan(period, minutes, roadmap, activity, memories, now = Date.now(), career = {}) {
  const budget = minutes || Number(memories.find(m => m.kind === "studyMinutes")?.value) || null;
  const days = { day: 1, week: 7, month: 30 }[period];
  const deadline = memories.find(m => m.kind === "deadline")?.value;
  const horizon = dateOnly(deadline) && Date.parse(deadline + "T23:59:59.999Z") >= now
    ? Math.min(days, 1 + Math.floor((Date.parse(deadline + "T23:59:59.999Z") - now) / day)) : days;
  const pending = [...activity.pending].sort((a, b) =>
    (Date.parse(a.due) || Infinity) - (Date.parse(b.due) || Infinity));
  const dated = pending.filter(t => t.due && Date.parse(t.due) <= now + horizon * day);
  const revision = career.assessments?.needsPractice?.[0];
  const topics = [...new Set([
    ...dated.map(t => t.title),
    ...(roadmap.priorities || []).slice(0, 1).map(t => t.task),
    ...(revision ? ["Revisit your interview question: " + revision.topic] : []),
    ...pending.map(t => t.title),
    ...(roadmap.priorities || []).slice(1).map(t => t.task),
    ...(career.gap?.missing || []).slice(0, 2).map(skill => "Check your current level in " + skill),
  ])].slice(0, horizon);
  const sessions = topics.map((topic, i) => ({
    fromDay: 1 + Math.floor(i * horizon / topics.length), throughDay: Math.floor((i + 1) * horizon / topics.length),
    topic, minutesPerDay: budget,
  }));
  return { source: "Suggested schedule from roadmap, tasks, career evidence and available time", period, days: horizon, dailyMinutes: budget, sessions };
}
const definitions = Object.entries(specs).map(([name, [parameters, description]]) => ({ type: "function", function: { name, description, parameters } }));
async function useTool(ctx, name, input) {
  requireThat(Object.hasOwn(specs, name), 400, "Unknown mentor tool.");
  const args = validate(specs[name][0], input);
  if (reads.includes(name) || name === "jobs" || name === "reviewOpening" || name === "compareOpenings") return { data: await ctx.readers[name](args) };
  if (name === "interviewSetup") {
    const evidence = await ctx.readers.assessments();
    const topics = args.topics ?? evidence.needsPractice.map(t => t.topic.slice(0,100)).slice(0,4);
    requireThat(Array.isArray(topics) && topics.length <= 6 && topics.every(t => typeof t === "string" && t.trim() && t.length <= 100), 400, "Invalid practice topics.");
    return { data: { role: ctx.profile.targetRole, type: args.type, mode: args.mode, topics } };
  }
  if (name === "studyPlan") {
    const [roadmap, activity, assessments] = await Promise.all([
      ctx.readers.roadmap(), ctx.readers.activity(), ctx.readers.assessments(),
    ]);
    return { data: makePlan(args.period, args.minutesPerDay, roadmap, activity, ctx.memories, Date.now(), { gap: ctx.gap, assessments }) };
  }
  return { proposal: await preview(ctx, name, args) };
}
module.exports = { definitions, useTool, validate, specs, makePlan };
