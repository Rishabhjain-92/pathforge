const test = require("node:test");
const assert = require("node:assert/strict");
const { placementCriteria, placementFit } = require("../services/opportunities/eligibility");
const { compensation } = require("../services/opportunities/facts");
const { interpret, parseFilters, rank } = require("../services/opportunities/search");
const { checkMessage } = require("../services/opportunities/message");
const { changesBetween, listingState } = require("../services/opportunities/listingChanges");
const { normalizeJob, boards } = require("../services/opportunities/boards");

test("explicit placement checks keep unknowns and distinguish a fresher from missing experience", () => {
  const criteria = placementCriteria("Class of 2026–2028. Applications close in 2029.\nB.Tech only\n2+ years of work experience required");
  assert.deepEqual(criteria.years.sort(), ["2026", "2027", "2028"]);
  const profile = { graduationYear: 2027, experienceYears: 0, degree: "B.Tech" };
  assert.deepEqual(placementFit(criteria, profile).checks.map(c => c.result), ["match", "gap", "match"]);
  assert.deepEqual(placementFit(criteria, {}).checks.map(c => c.result), ["unknown", "unknown", "unknown"]);
  assert.deepEqual(placementCriteria("Class of 2027 or earlier").years, []);
});

test("unknown batch is opt-in and a known mismatched batch is excluded", () => {
  const job = { title: "Analyst", skills: [], match: {}, graduationYears: [] };
  const filter = { graduation: "2027" };
  assert.equal(rank(job, parseFilters(filter), {}, Date.now()), null);
  const inclusive = parseFilters({ ...filter, includeUnknownBatch: "true" });
  assert.equal(typeof rank(job, inclusive, {}, Date.now()), "number");
  assert.equal(rank({ ...job, graduationYears: ["2028"] }, inclusive, {}, Date.now()), null);
});

test("Indian ranges, fixed stipend and variable compensation keep comparable units", () => {
  assert.deepEqual(interpret("analyst salary above 6.5 LPA"), { role: "analyst", minPay: "650000", currency: "INR", period: "year" });
  const range = compensation("Salary: ₹6–8 LPA");
  assert.deepEqual([range.min, range.max, range.period], [600000, 800000, "year"]);
  assert.equal(compensation("8 lakh CTC").guaranteedMin, null);
  const salary = compensation("Monthly stipend: ₹15k fixed + up to ₹5k incentive");
  assert.deepEqual([salary.min, salary.max, salary.incentive.max], [15000, 15000, 5000]);
  assert.equal(rank({ title: "Intern", match: {}, salary }, parseFilters({
    minPay: "18000", currency: "INR", period: "month",
  }), {}, Date.now()), null);
});

test("Hindi and Hinglish retain evidence and handle fee disclaimers separately", () => {
  for (const msg of ["Joining confirm karne ke liye ₹999 jama karo", "फीस जमा करें", "OTP bhejo"]) {
    assert.equal(checkMessage(msg).findings[0].evidence, msg);
  }
  for (const msg of ["Koi fees nahi deni hai", "OTP share mat karo", "फीस जमा नहीं करनी है"]) {
    assert.deepEqual(checkMessage(msg).findings, []);
  }
  assert.equal(checkMessage("Koi fees nahi deni hai lekin OTP bhejo").findings.length, 1);
});

test("opening changes retain the previous value and group a closure into one event", () => {
  const now = new Date();
  const open = listingState({ location: "Remote", salary: { label: "₹15k stipend" } }, now);
  assert.deepEqual(changesBetween(open, open), []);
  assert.deepEqual(changesBetween(open, { ...open, location: "Bengaluru" }), [
    { label: "Location", from: "Remote", to: "Bengaluru" },
  ]);
  assert.deepEqual(changesBetween(open, listingState(null, now)), [
    { label: "Availability", from: "Open", to: "Closed" },
  ]);
});

test("EU board applications are restricted to the configured employer and opening", () => {
  const board = boards.find(b => b.id === "groww");
  const job = { id: 123, title: "Intern", absolute_url: "https://job-boards.eu.greenhouse.io/groww/jobs/123" };
  assert.equal(normalizeJob(board, job).id, "123");
  assert.throws(() => normalizeJob(board, { ...job, absolute_url: job.absolute_url.replace("groww", "elsewhere") }));
});
