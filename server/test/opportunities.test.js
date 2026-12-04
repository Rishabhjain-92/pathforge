const test = require("node:test");
const assert = require("node:assert/strict");
const { boards, normalizeJob, plainText } = require("../services/opportunities/boards");
const { searchCatalog } = require("../services/opportunities/catalog");
const { validateMatch, matchResume } = require("../services/opportunities/match");
const { checkMessage } = require("../services/opportunities/message");

const board = boards.find(b => b.id === "gitlab");
const url = "https://job-boards.greenhouse.io/gitlab/jobs/123";
const source = { id: 123, title: "Backend Engineer Intern", absolute_url: url, location: { name: "Remote, India" } };
const job = normalizeJob(board, source);
const now = Date.UTC(2026, 10, 1);
const snapshot = { _id: board.id, checkedAt: new Date(now), jobs: [job] };
const filters = { role: "back-end developer", location: "india", type: "Internship", remote: true, page: 1 };

test("filters normalize role aliases and preserve listing provenance", () => {
  const result = searchCatalog([snapshot], filters, now);
  assert.equal(result.total, 1);
  assert.equal(searchCatalog([{ ...snapshot, jobs: [{ ...job, title: "Backend Intern" }] }], filters, now).total, 1);
  assert.equal(result.jobs[0].careers, board.careers);
  assert.equal(result.sources.filter(s => s.delayed).length, boards.length-1);
  assert.equal(searchCatalog([snapshot], { ...filters, type: "Jobs" }, now).total, 0);
});

test("stale boards and expired openings are excluded", () => {
  assert.equal(searchCatalog([snapshot], filters, now + 49 * 3600000).total, 0);
  const closed = { ...job, closesAt: new Date(now).toISOString() };
  assert.equal(searchCatalog([{ ...snapshot, jobs: [closed] }], filters, now).total, 0);
});

test("explicit employment classification and stable pagination", () => {
  const full = normalizeJob(board, { ...source, title: "Software Engineer", metadata: [{name:"Employment type", value:"Full-time"}] });
  assert.equal(full.type, "Full-time");
  const unspecified = normalizeJob(board, { ...source, title: "Software Engineer", location: { name: "Berlin" } });
  assert.equal(unspecified.type, "Job");
  assert.equal(unspecified.remote, false);
  const jobs = Array.from({ length: 18 }, (_, i) => ({ ...job, id: String(i) }));
  const page = n => searchCatalog([{ ...snapshot, jobs }], { ...filters, page: n }, now).jobs.map(j => j.id);
  assert.equal(page(1).length, 15);
  assert.equal(new Set([...page(1), ...page(2)]).size, 18);
});

test("feed text decodes escaped HTML and job URLs stay on their employer board", () => {
  assert.equal(plainText("&lt;p&gt;C++ &amp;amp; SQL&lt;/p&gt;"), "C++ & SQL");
  assert.throws(() => normalizeJob(board, { ...source, absolute_url: url.replace("/gitlab/", "/other/") }));
  assert.throws(() => normalizeJob(board, { ...source, absolute_url: url.replace("https:", "http:") }));
});

test("message check distinguishes payment requests from fee disclaimers", () => {
  for (const text of ["We never charge a registration fee.", "Do not pay ₹999.", "We pay ₹15,000 per month.", "Base pay: INR 15000.", "No application fees are required."]) {
    assert.deepEqual(checkMessage(text, url).findings, []);
  }
  for (const text of ["Pay ₹999 before the interview", "We do not charge a fee. However, pay INR 999 to join.", "Please transfer Rs. 499 for the joining kit"]) {
    assert.ok(checkMessage(text, url).findings.some(f => f.label.includes("payment")), text);
  }
  assert.ok(checkMessage("Please send your OTP", url).findings.some(f => f.label.includes("credential")));
});

test("a genuine listing does not clear a suspicious message", () => {
  const result = checkMessage("Apply " + url + "?utm_source=campus. Pay ₹500 first.", url);
  assert.deepEqual(result.findings.map(f => f.severity), ["warning"]);
  for (const link of [url.replace("/gitlab/", "/another/"), url.replace("123", "124"), url + "?redirect=elsewhere", "forms.gle/example"]) {
    assert.equal(checkMessage("Apply at " + link, url).findings[0].severity, "review");
  }
});

test("match retains only source-backed quotes, deduplicates and never invents evidence", () => {
  const posting = "Build reliable APIs. Experience with SQL required.";
  const resume = "I built reliable APIs.";
  const reqs = [{ postingQuote: "Build reliable APIs", resumeQuote: "built  reliable APIs", category: "required" },
    { postingQuote: "Experience with SQL", resumeQuote: "five years in SQL" }, { postingQuote: "Use React" }, { postingQuote: "Build reliable APIs" }];
  const result = validateMatch({ requirements: reqs }, posting, resume);
  assert.deepEqual([result.matched, result.total], [1, 2]);
  assert.equal(result.requirements[1].evidence, null);
  assert.throws(() => validateMatch({ requirements: [{ postingQuote: "invented" }] }, posting, resume));
});

test("model adapter validates the actual submitted text and propagates invalid output", async () => {
  const posting = "SQL data modeling required";
  const resume = "Designed SQL data models";
  const mock = content => ({ chat: { completions: { create: async opts => {
    assert.deepEqual(JSON.parse(opts.messages[1].content), { posting, resume });
    return { choices: [{message: { content }}] };
  }}}});
  const result = await matchResume(posting, resume, mock(JSON.stringify({requirements:[{ postingQuote: posting, resumeQuote: resume }]})));
  assert.equal(result.matched, 1);
  await assert.rejects(matchResume(posting, resume, mock("invalid")));
});
