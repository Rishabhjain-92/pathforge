const test = require("node:test");
const assert = require("node:assert/strict");
const { includesIndia } = require("../services/opportunities/location");
const { searchCatalog } = require("../services/opportunities/catalog");
const { parseFilters } = require("../services/opportunities/search");

test("Indian work locations are identified independently of remote eligibility and similar names", () => {
  for (const location of ["Bangalore", "Remote – India", "Noida, Uttar Pradesh", "Berlin / Gurugram"]) {
    assert.equal(includesIndia(location), true, location);
  }
  for (const location of [
    "Remote",
    "APAC",
    "Indianapolis, IN",
    "Hyderabad, Pakistan",
    "Remote except India",
    "US (India hours)",
  ]) {
    assert.equal(includesIndia(location), false, location);
  }
  assert.equal(includesIndia("Remote", "IN"), true);
  assert.equal(includesIndia("Delhi", "CA"), false);
});

test("India-first ordering precedes pagination and preserves international openings", () => {
  const now = Date.UTC(2026, 0, 4);
  const make = (id, location, day) => ({
    id: String(id),
    title: "Software Engineer",
    location,
    updatedAt: new Date(Date.UTC(2026, 0, day)).toISOString(),
    postedAt: new Date(Date.UTC(2026, 0, day)).toISOString(),
    skills: [],
  });
  const foreign = Array.from({ length: 16 }, (_, i) => make(i + 3, "London", 3));
  const snapshots = [
    {
      _id: "razorpaysoftwareprivatelimited",
      checkedAt: new Date(now),
      jobs: [make(1, "Bangalore", 1), make(2, "Kuala Lumpur", 3)],
    },
    { _id: "mongodb", checkedAt: new Date(now), jobs: [...foreign, make(19, "Bengaluru", 2)] },
  ];
  const page = (filters) => searchCatalog(snapshots, parseFilters({ sort: "Recent", ...filters }), now);
  assert.deepEqual(
    page({})
      .jobs.slice(0, 2)
      .map((j) => j.id),
    ["1", "19"],
  );
  assert.equal(page({}).total, 19);
  assert.equal(page({ page: "2" }).jobs.length, 4);
  assert.equal(page({ market: "India only" }).total, 2);
  assert.equal(page({ market: "Worldwide" }).jobs[0].inIndia, false);
  assert.equal(page({ location: "Bengaluru" }).total, 2);
  assert.equal(page({ location: "India" }).total, 2);
  assert.equal(page({ market: "Worldwide", indianEmployer: "true" }).total, 2);
  assert.deepEqual(
    page({ market: "India only", indianEmployer: "true" }).jobs.map((j) => j.id),
    ["1"],
  );
});
