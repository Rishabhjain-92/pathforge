const test = require("node:test");
const assert = require("node:assert/strict");
const { assess, inspectText, profileMatch } = require("../services/opportunities/assessment");
const { interpret, parseFilters } = require("../services/opportunities/search");
const { compensation } = require("../services/opportunities/facts");
const { messageLinks } = require("../services/opportunities/message");
const { transcribe } = require("../services/opportunities/ocr");

const now = Date.UTC(2026, 6, 1);
const listing = { official: true, screened: true, checkedAt: new Date(now) };

test("an employer fee disclaimer can qualify as low risk", () => {
  const findings = inspectText("We never charge a registration fee. This role involves React and SQL.");
  const result = assess({ ...listing, findings }, now);
  assert.deepEqual(findings, []);
  assert.equal(result.risk, "Low risk");
  assert.equal(result.allowApply, true);
});

test("an exact official opening cannot clear a payment request or an OTP request", () => {
  for (const message of [
    "Registration fee required before the interview.",
    "Please send your OTP to register.",
  ]) {
    const result = assess({ ...listing, findings: inspectText(message), forwarded: true }, now);
    assert.equal(result.risk, "High risk");
    assert.equal(result.allowApply, false);
    assert.ok(result.findings.some((f) => f.evidence));
  }
});

test("unknown provenance stays unscored and stale or incomplete evidence cannot yield low risk", () => {
  assert.equal(assess({ official: false, screened: true }, now).score, null);
  for (const result of [
    assess({ ...listing, screened: false }, now),
    assess(listing, now + 24 * 3600000),
    assess({ ...listing, forwarded: true }, now),
  ]) {
    assert.equal(result.risk, "Needs verification");
  }
});

test("the four example search intents work without an AI provider", () => {
  const cases = [
    [
      "Find remote React developer internships for freshers.",
      { role: "React developer", type: "Internship", mode: "Remote", level: "Fresher" },
    ],
    ["Find Python developer jobs in Jaipur.", { role: "Python developer", location: "Jaipur" }],
    [
      "Find full stack internships with a stipend above ₹15,000.",
      { role: "full stack", type: "Internship", minPay: "15000", currency: "INR", period: "month" },
    ],
    [
      "Find software engineering jobs for 2027 graduates.",
      { role: "software engineering", graduation: "2027" },
    ],
  ];
  for (const [query, expected] of cases) assert.deepEqual(interpret(query), expected);
});

test("pay filters require comparable units and the parser preserves uncertain dollar currency", () => {
  assert.throws(() => parseFilters({ minPay: "15000", currency: "INR" }));
  assert.equal(compensation("Annual base salary: $90,000–$100,000").currency, "$");
  assert.equal(compensation("Annual base salary: $90,000–$100,000 USD").period, "year");
  assert.equal(compensation("Stipend: ₹15,000–₹25,000/month").max, 25000);
});

test("profile fit measures published skills independently of the fraud score", () => {
  const result = profileMatch({ skills: ["SQL", "React"] }, { skills: ["React"] });
  assert.equal(result.percent, 50);
  assert.deepEqual(result.missing, ["SQL"]);
  assert.equal(profileMatch({ skills: [] }, { skills: ["React"] }).percent, null);
});

test("technical names do not generate a fictitious URL finding", () => {
  assert.deepEqual(messageLinks("Use Node.js, React.js and ASP.NET. Apply at jobs.example.test/123."), [
    "jobs.example.test/123",
  ]);
});

test("invalid screenshots are rejected before starting OCR", async () => {
  await assert.rejects(transcribe(Buffer.alloc(32)), { status: 400 });
});
