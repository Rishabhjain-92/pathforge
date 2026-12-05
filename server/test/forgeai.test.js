const test = require("node:test");
const assert = require("node:assert/strict");
const { roadmapFacts, assessInterviews, intents } = require("../services/forgeai/intelligence");
const { roleGap } = require("../services/roleGap");
const { useTool, makePlan } = require("../services/forgeai/toolkit");
const { historyFor, readStream } = require("../services/forgeai/agent");
const { memoryValue } = require("../services/forgeai/actions");

test("role-specific gaps differ and unknown roles retain an evidence gap", () => {
  assert.ok(roleGap(["SQL"], "Software Engineer", "").missing.includes("System Design"));
  assert.equal(roleGap(["SQL"], "Data Scientist", "").missing.includes("System Design"), false);
  assert.deepEqual(roleGap(["SQL"], "Data Scientist", "").matched, ["SQL"]);
  assert.equal(roleGap([], "Unlisted role", ""), null);
});
test("earlier roadmap months, profile gaps, and real activity guide the next step", () => {
  const date = "2026-08-08T12:00:00Z";
  const plan = { months: [
    { tasks: [{ task: "Read the introduction", completed: true }, { task: "Create a component", completed: true, completedAt: date },
      { task: "Practice CSS layout", weekNumber: 2 }, { task: "Practice SQL joins", weekNumber: 2 }] },
    { tasks: [{ task: "Advanced distributed design", weekNumber: 1 }] },
  ] };
  const facts = role => roadmapFacts(JSON.stringify(plan), { targetRole: role, skills: [] }, null, [], "What next?", Date.parse(date));
  assert.equal(facts("Frontend Developer").priorities[0].task, "Practice CSS layout");
  assert.equal(facts("Data Scientist").priorities[0].task, "Practice SQL joins");
  assert.equal(facts("Frontend Developer").percent, 40);
  assert.equal(facts("Frontend Developer").completedWithinDays[7], 1);
  assert.equal(facts("Frontend Developer").completionsWithoutDate, 1);
  plan.months[0].tasks.forEach(t => { t.completed = true; });
  assert.equal(facts("Frontend Developer").priorities[0].month, 2);
});
test("only graded answers establish weaknesses; score comparisons require comparable interviews", () => {
  const ungraded = { questions: [{ question: "Unanswered", score: 0, evaluation: "" }] };
  assert.equal(assessInterviews([ungraded], "weak skills").needsPractice.length, 0);
  const row = { role: "Developer", difficulty: "Beginner", type: "Technical", updatedAt: new Date(),
    feedback: { overall: "Evaluation recorded" }, questions: [{ question: "Explain SQL joins", evaluation: "Needs practice", score: 45 }] };
  const evidence = assessInterviews([{ ...row, overallScore: 75 }, { ...row, role: "Designer", overallScore: 95 }, { ...row, overallScore: 60 }], "SQL");
  assert.equal(evidence.needsPractice[0].score, 45);
  assert.equal(evidence.comparableScoreChange.points, 15);
  assert.ok(intents("How ready am I for internships?").includes("jobs"));
});
test("planning respects stated time and the known deadline; missing time stays unknown", () => {
  const plan = { priorities: [{ task: "Practice joins" }] };
  const pending = { pending: [{ title: "Review feedback" }] };
  const schedule = makePlan("week", null, plan, pending, [{ kind: "studyMinutes", value: "30" }, { kind: "deadline", value: "2026-08-09" }], Date.parse("2026-08-08T12:00:00Z"));
  assert.equal(schedule.days, 2);
  assert.equal(schedule.sessions[0].minutesPerDay, 30);
  assert.equal(makePlan("day", null, plan, pending, []).dailyMinutes, null);
});
test("tool arguments cannot change owner, invoke arbitrary operations, or bypass confirmation", async () => {
  const ctx = { profile: { targetRole: "Developer" }, memories: [] };
  await assert.rejects(useTool(ctx, "history", { owner: "another user" }));
  await assert.rejects(useTool(ctx, "constructor", {}));
  await assert.rejects(useTool(ctx, "confirm", {}));
  await assert.rejects(useTool(ctx, "createTask", { title: {}, reason: "invalid" }));
  assert.throws(() => memoryValue("deadline", "2026-02-31"));
  const { proposal } = await useTool(ctx, "changeGoal", { role: "Data Scientist", reason: "Explicit career change" });
  assert.equal(proposal.status, "pending");
  assert.equal(ctx.profile.targetRole, "Developer");
});
test("chat context excludes interrupted responses and preserves prior proposal outcomes", () => {
  const rows = [
    { question: "Career decision", answer: "Choose SQL", status: "complete", proposals: [{ label: "Save career memory", status: "accepted" }] },
    { question: "Next?", answer: "Incomplete", status: "failed" },
  ];
  const history = historyFor(rows, "decision");
  assert.equal(history.length, 1);
  assert.equal(history[0].decisions[0].status, "accepted");
});
test("a stream ending without a completion marker is an error", async () => {
  await assert.rejects(readStream([{ choices: [{ delta: { content: "Partial" } }] }], new AbortController().signal, () => {}, () => {}), /ended early/);
});

test("portfolio inputs constrain evidence and links; citations retain file contents and source date", () => {
  const { projectFields } = require("../services/forgeai/portfolio");
  const { sourceNotes } = require("../services/forgeai/references");
  const project = { title: "Planner", contribution: "Wrote the scheduler", files: [{ name: "schedule.js", excerpt: "  return jobs;" }] };
  assert.throws(() => projectFields({ ...project, demo: "javascript:invalid" }));
  assert.throws(() => projectFields({ ...project, files: [{ name: "source", excerpt: "x".repeat(3001) }] }));
  const at = new Date();
  const notes = sourceNotes("portfolio", { projects: [{ ...projectFields(project), at }] });
  assert.equal(notes[1].detail, project.files[0].excerpt);
  assert.equal(notes[1].at, at);
  assert.match(notes[1].label, /schedule\.js/);
});
