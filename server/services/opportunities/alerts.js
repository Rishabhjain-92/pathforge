const { Entry, Preference, Notice } = require("../../models/OpportunityWorkspace");
const { syncSavedOpenings } = require("./listingChanges");
const User = require("../../models/User");
const { searchCatalog, readSnapshots } = require("./catalog");

async function notify(owner, key, title, text, email = false) {
  await Notice.updateOne(
    { owner, key },
    {
      $setOnInsert: {
        title,
        text,
        email: email ? "pending" : "off",
        retryAt: new Date(),
        expiresAt: new Date(Date.now() + 60 * 86400000),
      },
    },
    { upsert: true },
  );
}

async function deliverEmail(now) {
  const url = process.env.OPPORTUNITY_EMAIL_WEBHOOK;
  if (!url?.startsWith("https://") || !process.env.OPPORTUNITY_EMAIL_SECRET) return;
  for (let i = 0; i < 20; i++) {
    const item = await Notice.findOneAndUpdate(
      { email: "pending", retryAt: { $lte: now } },
      { $set: { retryAt: new Date(+now + 3600000) } },
    );
    if (!item) break;
    const [user, pref] = await Promise.all([
      User.findById(item.owner).select("email settings.emailAlerts").lean(),
      Preference.findOne({ owner: item.owner }).lean(),
    ]);
    if (!pref?.alert?.email || !user || user.settings?.emailAlerts === false) {
      await Notice.updateOne({ _id: item._id }, { email: "off" });
      continue;
    }
    try {
      const response = await fetch(url, {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(8000),
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + process.env.OPPORTUNITY_EMAIL_SECRET,
          "Idempotency-Key": String(item._id),
        },
        body: JSON.stringify({ id: item._id, to: user.email, subject: item.title, text: item.text }),
      });
      if (response.ok) await Notice.updateOne({ _id: item._id }, { email: "sent" });
    } catch {
      /* The next run retries with the same delivery key. */
    }
  }
}

async function processAlerts() {
  const now = new Date();
  let snapshots;
  const due = Entry.find({ remindAt: { $lte: now, $ne: null } })
    .limit(200)
    .cursor();
  for await (const e of due) {
    await notify(
      e.owner,
      "reminder:" + e._id + ":" + Number(e.remindAt),
      "Application reminder",
      e.job.title + " · " + e.job.company,
    );
    await Entry.updateOne({ _id: e._id, remindAt: e.remindAt }, { $unset: { remindAt: 1 } });
  }
  for (let i = 0; i < 50; i++) {
    const pref = await Preference.findOneAndUpdate(
      { nextDigest: { $lte: now }, alert: { $ne: null } },
      { $set: { nextDigest: new Date(+now + 600000) } },
      { returnDocument: "after" },
    ).lean();
    if (!pref) break;
    snapshots ||= await readSnapshots();
    const user = await User.findById(pref.owner).select("skills targetRole graduationYear degree experienceYears").lean();
    if (!user) continue;
    const daily = pref.alert.frequency === "daily";
    const results = searchCatalog(
      snapshots,
      {
        ...pref.alert.filters,
        page: 1,
        sinceBoardCheck: daily ? null : pref.alert.boardChecks,
      },
      +now,
      user,
    );
    if (!results.sources.some((s) => s.checkedAt)) continue;
    const boardChecks = { ...pref.alert.boardChecks };
    const deadlines = new Map();
    for (const snapshot of snapshots) {
      if (!snapshot.checkedAt || +now - snapshot.checkedAt >= 48 * 3600000) continue;
      boardChecks[snapshot._id] = +snapshot.checkedAt;
      for (const job of snapshot.jobs) {
        const deadline = Date.parse(job.closesAt);
        if (deadline > +now && deadline <= +now + 2 * 86400000)
          deadlines.set(snapshot._id + "/" + job.id, job.closesAt);
      }
    }
    if (deadlines.size) {
      const closing = Entry.find({ owner: pref.owner, key: { $in: [...deadlines.keys()] } })
        .select("key job.title")
        .lean()
        .cursor();
      for await (const entry of closing) {
        const deadline = deadlines.get(entry.key);
        await notify(
          pref.owner,
          "deadline:" + entry.key + ":" + deadline,
          "Application deadline approaching",
          entry.job.title + " · " + deadline,
          pref.alert.email,
        );
      }
    }
    if (results.total) {
      const title = daily ? "Daily opportunity summary" : "New matching opportunities";
      const key = daily
        ? now.toISOString().slice(0, 10)
        : String(pref.alert.lastChecked || pref.alert.version);
      const items = results.jobs
        .slice(0, 5)
        .map(
          (j) =>
            j.title +
            " · " +
            j.company +
            (j.verification.allowApply ? "\n" + j.url : " · " + j.verification.risk),
        );
      await notify(
        pref.owner,
        (daily ? "daily:" : "new:") + key,
        title,
        results.total + " matching openings\n\n" + items.join("\n\n"),
        pref.alert.email,
      );
    }
    await Preference.updateOne(
      { _id: pref._id, "alert.version": pref.alert.version },
      {
        $set: {
          nextDigest: new Date(+now + (daily ? 24 : 6) * 3600000),
          "alert.lastChecked": +now,
          "alert.boardChecks": boardChecks,
        },
      },
    );
  }
  snapshots ||= await readSnapshots();
  for (const snapshot of snapshots) await syncSavedOpenings(snapshot);
  await deliverEmail(now);
}

function startAlerts() {
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try {
      await processAlerts();
    } catch {
      console.warn("Opportunity notifications will retry.");
    } finally {
      running = false;
    }
  };
  run();
  setInterval(run, 10 * 60000).unref();
}
module.exports = { startAlerts };
