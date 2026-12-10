const test = require("node:test");
const assert = require("node:assert/strict");
const {
  configuration,
  makePlan,
  nextLevel,
  weighted,
  comparisonKey,
  levels,
} = require("../services/interview/plan");
const { readReview, analyzeSpeech, canFollow } = require("../services/interview/engine");
const { chooseProblem, problemView } = require("../services/interview/coding");
const { buildReport } = require("../services/interview/report");
const { view } = require("../services/interview/sessions");

const base = configuration({ role: "Developer" });
const context = { skills: ["SQL"], weakTopics: ["Indexes"], missed: ["Indexes"] };
test("plans use real interests and weak topics, reserve placement coverage and bound difficulty", () => {
  const first = makePlan({ ...base, weakFocus: true }, context);
  const second = makePlan({ ...base, weakFocus: true }, { skills: ["Python"], weakTopics: ["Generators"] });
  assert.equal(first.schedule[0].topic, "Indexes");
  assert.equal(second.schedule[0].topic, "Generators");
  assert.deepEqual(
    makePlan({ ...base, type: "Placement" }, context).schedule.map((s) => s.round),
    ["Aptitude", "Coding", "Technical", "Project", "HR"],
  );
  assert.throws(() => configuration({ ...base, type: "Placement", count: 4 }));
  assert.throws(() => configuration({ ...base, mode: "real", minutes: 0 }));
  assert.equal(nextLevel({ plan: first }, { difficulty: "Intermediate" }, 90), "Advanced");
  assert.equal(nextLevel({ plan: first }, { difficulty: "Beginner" }, 20), "Beginner");
  assert.equal(
    nextLevel({ plan: makePlan({ ...base, adaptive: false }, context) }, { difficulty: "Intermediate" }, 90),
    "Intermediate",
  );
});
test("scores require quoted evidence and code correctness comes from executed cases", () => {
  const raw = {
    dimensions: {
      reasoning: { score: 90, evidence: "linear scan" },
      efficiency: { score: 99, evidence: "missing quote" },
    },
    confidence: "medium",
    correct: [],
    missing: [],
    incorrect: [],
    revision: [],
    recommendation: "",
    explanation: "Gave reasoning.",
    sample: "Explain the time cost.",
  };
  const weights = { codeCorrectness: 40, reasoning: 40, efficiency: 20 };
  const result = readReview(raw, weights, "I used a linear scan.", { passed: 1, total: 2 });
  assert.equal(result.dimensions.efficiency.score, null);
  assert.equal(result.score, 70);
  assert.equal(readReview(raw, weights, "No evidence.", null).score, null);
  assert.equal(weighted({ a: 0, b: null }, { a: 1, b: 1 }), 0);
  assert.throws(() =>
    readReview(
      { ...raw, dimensions: { reasoning: { score: 400, evidence: "claimed" } } },
      weights,
      "claimed",
      null,
    ),
  );
});
test("comparable cohorts include the grading version, mode and job requirements", () => {
  const row = {
    ...base,
    type: "Job",
    rubricVersion: "forge-1",
    config: { mode: "real", jobFingerprint: "one" },
  };
  for (const changed of [
    { ...row, rubricVersion: "legacy" },
    { ...row, config: { mode: "practice", jobFingerprint: "one" } },
    { ...row, config: { mode: "real", jobFingerprint: "two" } },
  ])
    assert.notEqual(comparisonKey(row), comparisonKey(changed));
});
test("real session responses redact internal plans, hints, pending questions and evaluations", () => {
  const q = {
    _id: "1",
    question: "Explain indexing.",
    topic: "SQL",
    hint: "private-hint",
    answer: "lookup",
    evaluation: "private-critique",
    score: 70,
    review: { sample: "private-sample" },
    answeredAt: new Date(),
  };
  const s = {
    config: { ...base, mode: "real" },
    plan: { secret: "private-rubric" },
    context: { resume: "private-resume" },
    pendingQuestion: { question: "private-next" },
    questions: [q],
    status: "in_progress",
  };
  assert.doesNotMatch(JSON.stringify(view(s)), /private-/);
  assert.equal(
    view({ ...s, config: { ...base, mode: "practice" } }).questions[0].review.sample,
    "private-sample",
  );
});
test("each fixed coding level supports twelve distinct challenges without exposing hidden cases", () => {
  for (const difficulty of levels) {
    const session = { questions: [] };
    for (let i = 0; i < 12; i++) {
      const p = chooseProblem(session, "Algorithms", difficulty);
      assert.ok(p);
      assert.equal(levels[p.level], difficulty);
      assert.ok(!session.questions.some((q) => q.problem === p.id));
      assert.ok(!Object.hasOwn(problemView(p.id), "hidden"));
      session.questions.push({ problem: p.id });
    }
  }
});
test("skips stay unassessed, follow-ups share primary weight and speech requires real timing", () => {
  const qs = [
    { topic: "SQL", round: "Technical", primary: 1, score: 100, answeredAt: new Date() },
    { topic: "SQL", round: "Technical", primary: 1, score: 50, answeredAt: new Date() },
    { topic: "API", round: "Technical", primary: 2, score: 25, answeredAt: new Date() },
    { topic: "API", round: "Technical", primary: 3, skipped: true, score: null },
  ];
  const { report } = buildReport({ questions: qs, context, plan: { schedule: qs }, elapsedMs: 60000 });
  assert.equal(report.score, 50);
  assert.equal(report.skipped, 1);
  assert.equal(report.answered, 3);
  assert.equal(analyzeSpeech(null, "a typed answer", "English"), null);
  assert.equal(
    analyzeSpeech({ durationMs: 10000, pausesMs: [2300] }, "um two words", "English").fillerCount,
    1,
  );
});

test("follow-ups respect the parent, remaining time, skips and session cap", () => {
  const plan = makePlan(base, context);
  const session = { plan, questions: [], deadline: new Date(600000) };
  const q = { primary: 1 };
  assert.equal(canFollow(session, q, false, 0), true);
  assert.equal(canFollow(session, { ...q, parentQuestionId: "earlier" }, false, 0), false);
  assert.equal(canFollow(session, q, true, 0), false);
  assert.equal(canFollow(session, q, false, 599000), false);
  session.questions = Array.from({ length: plan.maxFollowups }, () => ({ parentQuestionId: "earlier" }));
  assert.equal(canFollow(session, q, false, 0), false);
});
