const { canonicalLink } = require("../opportunities/message");
const { boards } = require("../opportunities/boards");
const { findListing, readSnapshots, searchCatalog } = require("../opportunities/catalog");
const { profileMatch } = require("../opportunities/assessment");
const { parseFilters } = require("../opportunities/search");
const { requireThat } = require("./errors");
const { clean } = require("./intelligence");

async function opening(key) {
  const [boardId, id] = key.split("/");
  const board = boards.find(b => b.id === boardId);
  requireThat(board && /^\d{1,15}$/.test(id) && key === boardId + "/" + id, 400, "Unknown opening.");
  const job = await findListing(board, id);
  requireThat(job, 409, "This opening is no longer active.");
  return job;
}
function describe(job, profile) {
  const key = job.board + "/" + job.id;
  return { key, title: clean(job.title), company: clean(job.company), location: clean(job.location),
    match: profileMatch(job, profile), risk: job.verification.risk, authenticity: job.verification.score,
    checkedAt: job.checkedAt, type: job.type, level: job.level, graduationYears: job.graduationYears,
    qualifications: clean(job.qualifications, 200), experience: clean(job.experience, 200), closesAt: job.closesAt,
    apply: job.verification.allowApply ? "/opportunities/apply/" + key : null };
}
async function matchingJobs(profile, filters) {
  const data = searchCatalog(await readSnapshots(), parseFilters(filters), Date.now(), profile);
  return { source: "PathForge employer boards", available: data.sources.some(s => s.checkedAt),
    role: data.role, total: data.total, jobs: data.jobs.slice(0, 4).map(j => describe(j, profile)) };
}
async function reviewOpening(reference, profile) {
  let key = reference;
  if (reference.startsWith("https://")) {
    // Match a stored employer URL locally. User-supplied URLs are never fetched.
    const snapshots = await readSnapshots();
    const url = canonicalLink(reference);
    key = "";
    for (const snapshot of snapshots) {
      const job = snapshot.jobs.find(j => j.url && canonicalLink(j.url) === url);
      if (job) { key = snapshot._id + "/" + job.id; break; }
    }
  }
  const job = await opening(key);
  return { source: "Current employer listing", available: true, total: 1, jobs: [describe(job, profile)] };
}
async function compareOpenings(first, second, profile) {
  requireThat(first !== second, 400, "Choose two different openings.");
  const jobs = await Promise.all([first, second].map(async key => {
    try { return describe(await opening(key), profile); }
    catch { return { key, unavailable: true }; }
  }));
  return { source: "Selected Job Finder listings", jobs };
}
module.exports = { matchingJobs, reviewOpening, opening, compareOpenings };
