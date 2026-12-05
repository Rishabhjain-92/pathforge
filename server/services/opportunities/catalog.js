const { syncSavedOpenings } = require("./listingChanges");
const { randomUUID } = require("node:crypto");
const Board = require("../../models/OpportunityBoard");
const { boards, normalizeJob, readBoard, schemaVersion } = require("./boards");

const { messageLinks, canonicalLink, parseMessageLink } = require("./message");

const { profileSkills } = require("./assessment");
const { decorate, rank, sortValue } = require("./search");
const hour = 3600000;
const maxAge = 48 * hour;
const pageSize = 15;

async function refreshBoard(board, fetchBoard = readBoard) {
  const now = new Date();
  const lease = randomUUID();
  try {
    const claimed = await Board.findOneAndUpdate(
      {
        _id: board.id,
        $or: [{ retryAt: { $exists: false } }, { retryAt: { $lte: now } }],
      },
      { $set: { lease, retryAt: new Date(+now + 60000) } },
      { upsert: true, returnDocument: "after", projection: { _id: 1 } },
    );
    if (!claimed) return "skipped";
  } catch (error) {
    // The existing or concurrently created snapshot already has a refresh scheduled.
    if (error.code === 11000) return "skipped";
    throw error;
  }
  try {
    const data = await fetchBoard(board);
    if (
      !Array.isArray(data.jobs) ||
      (Number.isInteger(data.meta?.total) && data.meta.total !== data.jobs.length)
    ) {
      throw new Error("Incomplete feed");
    }
    const previous = await Board.findById(board.id).select("jobs").lean();
    const priorJobs = new Map((previous?.jobs || []).map((job) => [job.id, job]));
    const unique = new Map();
    for (const entry of data.jobs) {
      if (entry.internal_job_id === null) continue;
      const prior = priorJobs.get(String(entry.id));
      const unchanged =
        prior?.schemaVersion === schemaVersion &&
        prior.screened &&
        prior.url === entry.absolute_url &&
        prior.updatedAt &&
        Date.parse(prior.updatedAt) === Date.parse(entry.updated_at) &&
        (Date.parse(prior.closesAt) || 0) === (Date.parse(entry.application_deadline) || 0);
      const job = unchanged ? prior : normalizeJob(board, entry);
      unique.set(entry.id, { ...job, firstSeenAt: prior?.firstSeenAt || now.toISOString() });
    }
    const jobs = [...unique.values()];
    const result = await Board.updateOne(
      { _id: board.id, lease },
      {
        $set: { jobs, checkedAt: now, retryAt: new Date(+now + 6 * hour) },
        $unset: { lease: 1, failedAt: 1 },
      },
    );
    if (result.modifiedCount) {
      await syncSavedOpenings({ _id: board.id, checkedAt: now, jobs }).catch(() =>
        console.warn("Saved opening updates will retry", board.id));
    }
    return result.modifiedCount ? "updated" : "skipped";
  } catch (error) {
    await Board.updateOne(
      { _id: board.id, lease },
      {
        $set: { failedAt: now, retryAt: new Date(+now + 5 * 60000) },
        $unset: { lease: 1 },
      },
    );
    console.warn("Opportunity feed refresh failed", board.id, error.message);
    return "failed";
  }
}

async function refreshCatalog() {
  const results = {};
  for (let i = 0; i < boards.length; i += 2) {
    await Promise.all(
      boards.slice(i, i + 2).map(async (board) => {
        results[board.id] = await refreshBoard(board);
      }),
    );
  }
  return results;
}

function startCatalog() {
  const run = () => refreshCatalog().catch(() => console.error("Could not refresh opportunity catalog"));
  run();
  setInterval(run, 5 * 60000).unref();
}

// Share employer snapshots briefly between searches. Never cache personal ranking data.
let snapshotsPromise;
let snapshotsExpireAt = 0;
function readSnapshots() {
  if (!snapshotsPromise || Date.now() >= snapshotsExpireAt) {
    snapshotsExpireAt = Date.now() + 15000;
    snapshotsPromise = Board.find({ _id: { $in: boards.map((board) => board.id) } })
      .select("jobs checkedAt failedAt")
      .lean()
      .exec()
      .catch((error) => {
        snapshotsPromise = null;
        throw error;
      });
  }
  return snapshotsPromise;
}

function searchCatalog(snapshots, filters, now = Date.now(), profile = {}) {
  const active = snapshots.filter((s) => s.checkedAt && now - s.checkedAt.getTime() < maxAge);
  const matches = [];
  let indiaEntryLevelOpenings = 0;
  const preparedProfile = { ...profile, skillSet: profileSkills(profile) };
  for (const snapshot of active) {
    const board = boards.find((b) => b.id === snapshot._id);
    if (!board) continue;
    for (const entry of snapshot.jobs) {
      if (entry.closesAt && Date.parse(entry.closesAt) <= now) continue;
      if (entry.inIndia && (entry.type === "Internship" || entry.level === "Fresher")) indiaEntryLevelOpenings++;
      const lastSync = filters.sinceBoardCheck?.[board.id];
      if (lastSync && !(Date.parse(entry.firstSeenAt) > lastSync)) continue;
      const job = decorate(entry, board, snapshot, preparedProfile, now);
      const relevance = rank(job, filters, preparedProfile, now);
      if (relevance !== null) matches.push({ ...job, relevance });
    }
  }
  const indiaFirst = !filters.market || filters.market === "India first";
  // Apply market ordering before pagination, including results used for saved-search alerts.
  const tier = (job) => (job.inIndia ? (job.indianEmployer ? 2 : 1) : 0);
  matches.sort(
    (a, b) =>
      (indiaFirst ? tier(b) - tier(a) : 0) ||
      sortValue(b, filters.sort) - sortValue(a, filters.sort) ||
      (b.updatedAt || "").localeCompare(a.updatedAt || "") ||
      a.board.localeCompare(b.board) ||
      a.id.localeCompare(b.id),
  );
  const start = (filters.page - 1) * pageSize;
  const sources = boards.map((board) => {
    const snapshot = active.find((s) => s._id === board.id);
    return {
      company: board.name,
      checkedAt: snapshot?.checkedAt || null,
      delayed: !snapshot || Boolean(snapshot.failedAt) || now - snapshot.checkedAt > 7 * hour,
    };
  });
  return {
    jobs: matches.slice(start, start + pageSize),
    total: matches.length,
    indiaEntryLevelOpenings,
    page: filters.page,
    pages: Math.ceil(matches.length / pageSize),
    role: filters.role,
    sources,
  };
}

function identifySources(message, snapshots, now = Date.now()) {
  const urls = new Set(messageLinks(message).map(parseMessageLink).filter(Boolean));
  if (!urls.size) return [];
  const sources = [];
  for (const snapshot of snapshots) {
    if (!snapshot.checkedAt || now - snapshot.checkedAt >= maxAge) continue;
    const board = boards.find((b) => b.id === snapshot._id);
    if (!board) continue;
    for (const job of snapshot.jobs) {
      if (job.closesAt && Date.parse(job.closesAt) <= now) continue;
      if (urls.has(canonicalLink(job.url))) {
        sources.push({
          company: board.name,
          title: job.title,
          screened: job.screened === true,
          signals: job.signals || [],
          salary: job.salary,
          location: job.location,
          url: job.url,
          checkedAt: snapshot.checkedAt,
        });
      }
    }
  }
  return sources;
}

async function findListing(board, id) {
  const snapshot = await Board.findOne(
    { _id: board.id, checkedAt: { $gt: new Date(Date.now() - maxAge) }, "jobs.id": id },
    { checkedAt: 1, jobs: { $elemMatch: { id } } },
  ).lean();
  const job = snapshot?.jobs[0];
  return job && (!job.closesAt || Date.parse(job.closesAt) > Date.now())
    ? decorate(job, board, snapshot, {}, Date.now())
    : null;
}

module.exports = {
  refreshBoard,
  refreshCatalog,
  startCatalog,
  searchCatalog,
  findListing,
  readSnapshots,
  identifySources,
};
