const { Entry } = require("../../models/OpportunityWorkspace");

function listingState(job, checkedAt) {
  if (!job || (job.closesAt && Date.parse(job.closesAt) <= +checkedAt)) return { availability: "Closed" };
  return {
    availability: "Open", location: job.location || null, mode: job.mode || null,
    pay: job.salary?.summary || job.salary?.label || null, deadline: job.closesAt || null,
  };
}
const labels = { availability: "Availability", location: "Location", mode: "Work mode", pay: "Pay", deadline: "Deadline" };
function changesBetween(before, after) {
  const keys = before.availability !== after.availability ? ["availability"] : Object.keys(labels);
  return keys.filter(k => before[k] !== after[k]).map(k => ({
    label: labels[k], from: before[k] || "Unspecified", to: after[k] || "Unspecified",
  }));
}

// One atomic write advances the baseline and appends its in-app notification. Replays are harmless.
async function syncSavedOpenings(snapshot) {
  if (!snapshot.checkedAt || snapshot.failedAt) return;
  const checked = new Date(snapshot.checkedAt);
  const jobs = new Map(snapshot.jobs.map(j => [j.id, j]));
  const due = { "job.board": snapshot._id, createdAt: { $lte: checked },
    $or: [{ listingCheckedAt: null }, { listingCheckedAt: { $lt: checked } }] };
  const entries = Entry.find(due).select("job listingState listingCheckedAt").lean().cursor();
  for await (const entry of entries) {
    const current = jobs.get(entry.job.id);
    const after = listingState(current, checked);
    const before = entry.listingState || listingState(entry.job, entry.job.checkedAt ? new Date(entry.job.checkedAt) : checked);
    // Re-extracting an unchanged posting may improve pay formatting on older bookmarks.
    if (!entry.listingState && entry.job.schemaVersion !== current?.schemaVersion &&
        entry.job.updatedAt && entry.job.updatedAt === current?.updatedAt && after.availability === "Open")
      before.pay = after.pay;
    const fields = changesBetween(before, after);
    const update = { $set: { listingState: after, listingCheckedAt: checked } };
    if (fields.length) update.$push = { listingChanges: { $each: [{ at: checked, fields, read: false }], $slice: -12 } };
    await Entry.updateOne({ _id: entry._id, listingCheckedAt: entry.listingCheckedAt ?? null }, update, { timestamps: false });
  }
}
module.exports = { syncSavedOpenings, changesBetween, listingState };
