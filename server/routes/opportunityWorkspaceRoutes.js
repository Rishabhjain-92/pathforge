const router = require("express").Router();
const { randomUUID } = require("node:crypto");
const { Entry, Notice, Report, Preference, SavedCheck, statuses } = require("../models/OpportunityWorkspace");
const { boards } = require("../services/opportunities/boards");
const User = require("../models/User");
const { decorate, parseFilters } = require("../services/opportunities/search");
const { assess, profileMatch } = require("../services/opportunities/assessment");
const { findListing, readSnapshots } = require("../services/opportunities/catalog");
const emailConfigured = () =>
  Boolean(
    process.env.OPPORTUNITY_EMAIL_WEBHOOK?.startsWith("https://") && process.env.OPPORTUNITY_EMAIL_SECRET,
  );

router.get("/", async (req, res) => {
  const owner = req.user.id;
  const [entries, pref, notices, savedChecks] = await Promise.all([
    Entry.find({ owner }).sort({ updatedAt: -1 }).lean(),
    Preference.findOne({ owner }).lean(),
    Notice.find({ owner }).sort({ createdAt: -1 }).limit(50).lean(),
    SavedCheck.find({ owner })
      .select("title risk score reviewedAt indicators source")
      .sort({ reviewedAt: -1 })
      .limit(10)
      .lean(),
  ]);
  if (entries.length) {
    const [snapshots, user] = await Promise.all([
      readSnapshots(),
      User.findById(owner).select("skills graduationYear degree experienceYears").lean(),
    ]);
    const now = Date.now(),
      wanted = new Set(entries.map((e) => e.key)),
      live = new Map();
    for (const snapshot of snapshots) {
      const board = boards.find((b) => b.id === snapshot._id);
      if (!board || !snapshot.checkedAt || now - snapshot.checkedAt >= 48 * 3600000) continue;
      for (const job of snapshot.jobs) {
        const key = board.id + "/" + job.id;
        if (wanted.has(key) && (!job.closesAt || Date.parse(job.closesAt) > now))
          live.set(key, decorate(job, board, snapshot, user || {}, now));
      }
    }
    const confirmed = new Set(snapshots.filter(s => s.checkedAt && !s.failedAt &&
      now - s.checkedAt < 48 * 3600000).map(s => s._id));
    for (const entry of entries)
      entry.job = live.get(entry.key) || {
        ...entry.job,
        closed: confirmed.has(entry.job.board) || Boolean(entry.job.closesAt && Date.parse(entry.job.closesAt) <= now),
        match: profileMatch(entry.job, user || {}),
        verification: {
          ...assess(
            {
              official: false,
              screened: false,
              checkedAt: entry.job.checkedAt,
              findings: entry.job.signals || [],
            },
            now,
          ),
          missing: [
            "The current employer catalog could not confirm that this saved opening is still available.",
          ],
          allowApply: false,
        },
      };
  }
  const changes = entries.flatMap(e => (e.listingChanges || []).map(event => ({
    _id: e._id + ":" + Number(event.at), read: event.read, createdAt: event.at,
    title: "Saved opening updated · " + e.job.title,
    text: event.fields.map(f => f.label + ": " + f.from + " → " + f.to).join("\n"),
  })));
  res.json({
    entries,
    savedChecks,
    alert: pref?.alert || null,
    history: pref?.history || [],
    notices: [...notices, ...changes.filter(c => Date.now() - c.createdAt < 60 * 86400000)].sort((a,b) => b.createdAt - a.createdAt).slice(0, 50),
    statuses,
    emailAvailable: emailConfigured(),
  });
});

router.put("/alert", async (req, res) => {
  const body = req.body;
  if (!body || typeof body.enabled !== "boolean") return res.sendStatus(400);
  let filters;
  try {
    filters = parseFilters(body.filters || {});
  } catch (e) {
    return res.status(400).json({ message: e.message });
  }
  if (body.email && !emailConfigured())
    return res.status(422).json({ message: "Email delivery is unavailable." });
  if (body.frequency !== undefined && !["daily", "new"].includes(body.frequency))
    return res.status(400).json({ message: "Choose a valid alert frequency." });
  const alert = body.enabled
    ? { filters, frequency: body.frequency || "new", email: body.email === true, version: randomUUID() }
    : null;
  await Preference.updateOne(
    { owner: req.user.id },
    { $set: { alert, nextDigest: alert ? new Date() : null } },
    { upsert: true },
  );
  res.json({ alert });
});
router.post("/history", async (req, res) => {
  const role = req.body?.role;
  if (typeof role !== "string" || role.length > 200) return res.sendStatus(400);
  if (role.trim())
    await Preference.updateOne(
      { owner: req.user.id },
      { $push: { history: { $each: [role.trim()], $slice: -12 } } },
      { upsert: true },
    );
  res.sendStatus(204);
});
router.patch("/notices", async (req, res) => {
  await Entry.updateMany({ owner: req.user.id, "listingChanges.read": false },
    { $set: { "listingChanges.$[change].read": true } }, { arrayFilters: [{ "change.read": false }], timestamps: false });
  await Notice.updateMany({ owner: req.user.id, read: false }, { read: true });
  res.sendStatus(204);
});
router.delete("/", async (req, res) => {
  await Promise.all(
    [Entry, Notice, Report, Preference, SavedCheck].map((model) => model.deleteMany({ owner: req.user.id })),
  );
  res.sendStatus(204);
});
router.use("/:board/:id", (req, res, next) => {
  const board = boards.find((b) => b.id === req.params.board);
  if (!board || !/^\d{1,15}$/.test(req.params.id)) return res.sendStatus(404);
  res.locals.board = board;
  res.locals.filter = { owner: req.user.id, key: board.id + "/" + req.params.id };
  next();
});
router.put("/:board/:id", async (req, res) => {
  const filter = res.locals.filter;
  const existing = await Entry.findOne(filter).lean();
  if (existing) return res.json(existing);
  const job = await findListing(res.locals.board, req.params.id);
  if (!job) return res.status(410).json({ message: "This opening is no longer active." });
  const entry = await Entry.findOneAndUpdate(
    filter,
    { $setOnInsert: { job, status: "Saved", history: [{ status: "Saved", at: new Date() }] } },
    { upsert: true, returnDocument: "after" },
  ).lean();
  res.json(entry);
});
router.patch("/:board/:id", async (req, res) => {
  const { status, notes, appliedAt, interviewAt, remindAt, version } = req.body || {};
  if (
    !statuses.includes(status) ||
    typeof notes !== "string" ||
    notes.length > 3000 ||
    typeof version !== "string" ||
    !Number.isFinite(Date.parse(version))
  )
    return res.status(400).json({ message: "Invalid tracker entry." });
  const changes = { status, notes };
  for (const [k, v] of Object.entries({ appliedAt, interviewAt, remindAt })) {
    if (v && (typeof v !== "string" || !Number.isFinite(Date.parse(v))))
      return res.status(400).json({ message: "Invalid date." });
    changes[k] = v ? new Date(v) : null;
  }
  const filter = { ...res.locals.filter, updatedAt: new Date(version) };
  const old = await Entry.findOne(filter).select("status").lean();
  if (!old) return res.status(409).json({ message: "This entry changed. Reload the tracker." });
  const update = { $set: changes };
  if (old.status !== status) update.$push = { history: { status, at: new Date() } };
  const entry = await Entry.findOneAndUpdate(filter, update, { returnDocument: "after" }).lean();
  if (!entry) return res.status(409).json({ message: "This entry changed. Reload the tracker." });
  res.json(entry);
});
router.delete("/:board/:id", async (req, res) => {
  await Entry.deleteOne(res.locals.filter);
  res.sendStatus(204);
});
router.put("/:board/:id/report", async (req, res) => {
  const reason = req.body?.reason;
  if (typeof reason !== "string" || reason.trim().length < 5 || reason.length > 1500)
    return res.status(400).json({ message: "Describe the issue in 5–1,500 characters." });
  if (!(await findListing(res.locals.board, req.params.id))) return res.sendStatus(410);
  await Report.updateOne(res.locals.filter, { $set: { reason: reason.trim() } }, { upsert: true });
  res.sendStatus(204);
});
module.exports = router;
