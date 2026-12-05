const { createHash } = require("node:crypto");
const mongoose = require("mongoose");
const User = require("../../models/User");
const { Conversation, Memory, Task } = require("../../models/ForgeAI");
const { Entry } = require("../../models/OpportunityWorkspace");
const { opening } = require("./openings");
const { requireThat } = require("./errors");
const { json } = require("./intelligence");

const digest = value => createHash("sha256").update(String(value ?? "")).digest("hex");
const text = (s, max) => typeof s === "string" && s.trim().length > 0 && s.length <= max;
function dateOnly(s) {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s))
    && new Date(s).toISOString().slice(0, 10) === s;
}
function memoryValue(kind, value) {
  requireThat(["preference", "decision", "studyMinutes", "deadline"].includes(kind) && text(value, 240), 400, "Invalid career memory.");
  value = value.trim();
  if (kind === "studyMinutes") requireThat(/^\d{1,3}$/.test(value) && +value >= 1 && +value <= 960, 400, "Enter 1–960 daily study minutes.");
  if (kind === "deadline") requireThat(dateOnly(value), 400, "Choose a valid deadline date.");
  return value;
}
// Only this preview is exposed to the model. Execution is a separate authenticated HTTP decision.
async function preview(ctx, kind, input) {
  const { reason, ...fields } = input;
  const out = { kind, reason, change: fields, status: "pending" };
  if (kind === "appendRoadmapTask" || kind === "reviseRoadmapTask") {
    const raw = (await ctx.rawRoadmap())?.roadmap;
    const month = json(raw)?.months?.[fields.month - 1];
    requireThat(Array.isArray(month?.tasks), 409, "Choose an existing roadmap month.");
    out.version = digest(raw);
    out.change.monthTitle = month.title;
    if (kind === "reviseRoadmapTask") {
      const old = month.tasks[fields.index - 1];
      requireThat(old && !old.completed, 409, "Only a pending roadmap task can be revised.");
      out.change.before = old.task;
      out.label = "Revise roadmap task";
    } else {
      requireThat(month.tasks.length < 40, 409, "This month already has 40 tasks.");
      out.label = "Add roadmap task";
    }
  } else if (kind === "changeGoal") {
    out.change.before = ctx.profile.targetRole;
    out.version = digest(ctx.profile.targetRole);
    out.label = "Change target role";
  } else if (kind === "remember") {
    out.change.value = memoryValue(fields.kind, fields.value);
    out.label = "Save career memory";
    if (["studyMinutes", "deadline"].includes(fields.kind)) {
      const prior = ctx.memories.find(m => m.kind === fields.kind);
      out.change.before = prior?.value || null;
    }
  } else if (kind === "createTask") {
    requireThat(!fields.due || dateOnly(fields.due), 400, "Choose a valid reminder date.");
    out.label = fields.due ? "Create task with reminder" : "Create learning task";
  } else if (kind === "saveOpening") {
    const job = await opening(fields.key);
    out.change.title = job.title;
    out.change.company = job.company;
    out.label = "Save opening";
  } else {
    requireThat(false, 400, "Unsupported proposal.");
  }
  return out;
}

async function execute(owner, proposal, session) {
  const { kind, change, version } = proposal;
  if (kind === "changeGoal" || kind === "reviseRoadmapTask" || kind === "appendRoadmapTask") {
    const user = await User.findById(owner).select("targetRole roadmap").session(session);
    requireThat(user, 404, "Career profile unavailable.");
    if (kind === "changeGoal") {
      requireThat(digest(user.targetRole?.trim() || "") === version, 409, "Your target role changed. Request a fresh proposal.");
      user.targetRole = change.role;
    } else {
      requireThat(digest(user.roadmap) === version, 409, "Your roadmap changed. Request a fresh proposal.");
      const roadmap = json(user.roadmap);
      const month = roadmap.months[change.month - 1];
      if (kind === "reviseRoadmapTask") month.tasks[change.index - 1].task = change.title;
      else month.tasks.push({ task: change.title, category: change.category, difficulty: change.difficulty, weekNumber: change.week, completed: false });
      const tasks = roadmap.months.flatMap(m => m.tasks);
      user.roadmap = JSON.stringify(roadmap);
      user.roadmapProgress = Math.round(100 * tasks.filter(t => t.completed).length / tasks.length);
    }
    await user.save({ session });
  } else if (kind === "remember") {
    const value = memoryValue(change.kind, change.value);
    const singleton = ["studyMinutes", "deadline"].includes(change.kind);
    const filter = { owner, kind: change.kind };
    if (!singleton) filter.value = value;
    const prior = await Memory.findOne(filter).session(session);
    requireThat(!singleton || (prior?.value || null) === change.before, 409, "This preference changed. Request a fresh proposal.");
    if (prior) {
      prior.value = value;
      await prior.save({ session });
    } else {
      requireThat(await Memory.countDocuments({ owner }).session(session) < 32, 409, "Remove an older memory before adding another.");
      await Memory.create([{ owner, kind: change.kind, value, ...(singleton ? { singleton: change.kind } : {}) }], { session });
    }
  } else if (kind === "createTask") {
    await Task.create([{ owner, title: change.title, due: change.due ? new Date(change.due + "T00:00:00Z") : null }], { session });
  } else if (kind === "saveOpening") {
    const job = await opening(change.key);
    await Entry.updateOne({ owner, key: change.key }, { $setOnInsert: {
      job, status: "Saved", history: [{ status: "Saved", at: new Date() }],
    } }, { upsert: true, session });
  } else requireThat(false, 400, "Unsupported proposal.");
}

async function decide(owner, chatId, proposalId, decision) {
  // A multi-document transaction keeps the receipt and its effect together, including on retries.
  const filter = { owner, _id: chatId, "turns.proposals._id": proposalId };
  return mongoose.connection.transaction(async session => {
    const chat = await Conversation.findOne(filter).session(session);
    const proposal = chat?.turns.flatMap(t => t.proposals).find(p => p.id === proposalId);
    requireThat(proposal, 404, "Proposal unavailable.");
    if (proposal.status === decision) return { status: proposal.status, label: proposal.label };
    requireThat(proposal.status === "pending", 409, "This proposal already has a decision.");
    if (decision === "accepted") await execute(owner, proposal, session);
    proposal.status = decision;
    proposal.decidedAt = new Date();
    await chat.save({ session });
    return { status: decision, label: proposal.label };
  });
}
module.exports = { preview, decide, memoryValue, dateOnly };
