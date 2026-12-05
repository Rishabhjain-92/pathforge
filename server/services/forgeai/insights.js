const { createHash } = require("node:crypto");
const { Insight, Task } = require("../../models/ForgeAI");
const { day } = require("./intelligence");
const rules = require("../../config/forgeAI.json");

async function raiseReminders(owner, now = new Date()) {
  const filter = { due: { $ne: null, $lte: now }, completedAt: null, reminderRaisedAt: null };
  if (owner) filter.owner = owner;
  const result = await Task.updateMany(filter, { $set: { reminderRaisedAt: now } });
  return result.modifiedCount;
}
async function currentInsights(ctx, roadmap, assessments, now = Date.now()) {
  const items = [];
  function add(event, identity, text) {
    const key = createHash("sha256").update(JSON.stringify([event, identity])).digest("hex");
    items.push({ owner: ctx.owner, key, text });
  }
  if (roadmap.total > 0 && roadmap.completed === roadmap.total)
    add("roadmapComplete", [roadmap.generatedAt, roadmap.total], "You completed all " + roadmap.total + " tasks in your saved roadmap. Review your next milestone.");
  const change = assessments.comparableScoreChange;
  if (change?.points > 0) add("interviewImproved", [change.at, change.latest],
    "Your latest comparable " + change.role + " mock interview rose from " + change.previous + " to " + change.latest + "/100.");
  const last = roadmap.recentCompletions?.[0];
  if (last && roadmap.priorities.length && now - Date.parse(last.completedAt) >= 7 * day)
    add("roadmapPause", [last.completedAt, roadmap.priorities[0].task], "Your last dated roadmap completion was over a week ago. Your next pending topic is " + roadmap.priorities[0].task + ".");
  const deadline = ctx.memories.find(m => m.kind === "deadline")?.value;
  if (deadline && Date.parse(deadline + "T23:59:59Z") >= now && Date.parse(deadline) - now <= rules.deadlineWindowDays * day)
    add("upcomingDeadline", deadline, "Your saved career deadline is " + deadline + ". Review the remaining milestones.");
  if (!items.length) return [];
  const filter = { owner: ctx.owner, key: { $in: items.map(i => i.key) } };
  const existing = await Insight.find(filter).lean();
  const needed = items.filter(item => !existing.some(i => i.key === item.key));
  await Promise.all(needed.map(async item => {
    try {
      await Insight.updateOne({ owner: item.owner, key: item.key }, { $setOnInsert: item }, { upsert: true });
    } catch (e) { if (e.code !== 11000) throw e; }
  }));
  return Insight.find({ ...filter, dismissedAt: null }).select("text createdAt").sort({ createdAt: -1 }).lean();
}
module.exports = { currentInsights, raiseReminders };
