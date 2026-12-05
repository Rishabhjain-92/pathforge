const express = require("express");
const mongoose = require("mongoose");
const protect = require("../middleware/authMiddleware");
const { Conversation, Memory, Task, Usage, Insight, Project } = require("../models/ForgeAI");
const { projectFields } = require("../services/forgeai/portfolio");
const { dashboard } = require("../services/forgeai/context");
const { respond, summaryFor } = require("../services/forgeai/agent");
const { decide, memoryValue } = require("../services/forgeai/actions");
const { MentorError, requireThat } = require("../services/forgeai/errors");
const rules = require("../config/forgeAI.json");
const id = value => typeof value === "string" && /^[0-9a-f]{24}$/i.test(value);
const owned = req => ({ owner: req.user.id, _id: req.params.chat });
const router = express.Router();
router.use(protect, (req, res, next) => {
  requireThat(id(req.user?.id), 401, "Sign in to use ForgeAI.");
  res.set("Cache-Control", "no-store");
  next();
});
for (const param of ["chat", "proposal", "turn", "memory", "task", "insight", "project"]) router.param(param, (req, res, next, value) => {
  requireThat(id(value), 404, "Record unavailable.");
  next();
});
function publicError(error) {
  if (error instanceof MentorError) return error;
  if (error.code === 20) return new MentorError(503, "Confirmation requires MongoDB transaction support. Configure a replica set or Atlas and retry.");
  if (error.status === 429) return new MentorError(429, "The AI provider is at capacity. Please try again later.");
  return new MentorError(503, "ForgeAI could not finish this request. Please try again.");
}
async function expireRun(filter) {
  await Conversation.updateOne({ ...filter, leaseUntil: { $lte: new Date() } }, {
    $unset: { runId: 1, leaseUntil: 1 },
    $set: { "turns.$[t].status": "stopped", "turns.$[t].error": "Generation was interrupted. You can regenerate the response." },
  }, { arrayFilters: [{ "t.status": "running" }] });
}
async function reserveQuota(owner) {
  const hour = Math.floor(Date.now() / 3600000);
  try {
    await Usage.updateOne({ _id: owner + ":" + hour, count: { $lt: rules.turnsPerHour } }, {
      $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date((hour + 2) * 3600000) },
    }, { upsert: true });
  } catch (error) {
    if (error.code === 11000) throw new MentorError(429, "Hourly ForgeAI limit reached. Try again after the hour.");
    throw error;
  }
}
router.get("/projects", async (req, res) => {
  const filter = { owner: req.user.id };
  if (req.query.before !== undefined) {
    requireThat(id(req.query.before), 400, "Invalid project cursor.");
    filter._id = { $lt: req.query.before };
  }
  const rows = await Project.find(filter).select("-owner -files.excerpt").sort({ _id: -1 }).limit(21).lean();
  res.json({ items: rows.slice(0, 20), hasMore: rows.length > 20 });
});
router.get("/projects/:project", async (req, res) => {
  const project = await Project.findOne({ owner: req.user.id, _id: req.params.project }).select("-owner").lean();
  requireThat(project, 404, "Project unavailable.");
  res.json(project);
});
router.post("/projects", async (req, res) => {
  const project = await Project.create({ owner: req.user.id, ...projectFields(req.body) });
  res.status(201).json({ _id: project._id });
});
router.put("/projects/:project", async (req, res) => {
  const fields = projectFields(req.body);
  requireThat(typeof req.body.version === "string" && Number.isFinite(Date.parse(req.body.version)), 400, "Missing project version.");
  const result = await Project.updateOne({ owner: req.user.id, _id: req.params.project, updatedAt: new Date(req.body.version) }, { $set: fields });
  requireThat(result.matchedCount, 409, "Project changed or was removed. Reopen it before editing.");
  res.sendStatus(204);
});
router.delete("/projects/:project", async (req, res) => {
  const result = await Project.deleteOne({ owner: req.user.id, _id: req.params.project });
  requireThat(result.deletedCount, 404, "Project unavailable.");
  res.sendStatus(204);
});
router.get("/context", async (req, res) => res.json(await dashboard(req.user.id)));
router.get("/conversations", async (req, res) => {
  const { q = "", before, beforeId } = req.query;
  requireThat(typeof q === "string" && q.length <= 90, 400, "Invalid search.");
  const filter = { owner: req.user.id };
  if (q.trim()) filter.title = { $regex: q.trim().replace(/[.*+?^$()|[\]\\]/g, "\\$&"), $options: "i" };
  if (before !== undefined || beforeId !== undefined) {
    requireThat(typeof before === "string" && !isNaN(Date.parse(before)) && id(beforeId), 400, "Invalid cursor.");
    filter.$or = [{ updatedAt: { $lt: new Date(before) } }, { updatedAt: new Date(before), _id: { $lt: beforeId } }];
  }
  const rows = await Conversation.find(filter).select("title updatedAt").sort({ updatedAt: -1, _id: -1 }).limit(31).lean();
  res.json({ items: rows.slice(0, 30), hasMore: rows.length > 30 });
});
router.post("/conversations", async (req, res) => {
  const chat = await Conversation.create({ owner: req.user.id });
  res.status(201).json({ _id: chat._id, title: chat.title, updatedAt: chat.updatedAt, turns: [] });
});
router.get("/conversations/:chat", async (req, res) => {
  await expireRun(owned(req));
  const chat = await Conversation.findOne(owned(req)).select("title turns updatedAt").lean();
  requireThat(chat, 404, "Conversation unavailable.");
  res.json(chat);
});
router.patch("/conversations/:chat", async (req, res) => {
  const title = req.body?.title;
  requireThat(typeof title === "string" && title.trim() && title.length <= 90, 400, "Enter a title of up to 90 characters.");
  const result = await Conversation.updateOne(owned(req), { $set: { title: title.trim() } });
  requireThat(result.matchedCount, 404, "Conversation unavailable.");
  res.sendStatus(204);
});
router.delete("/conversations/:chat", async (req, res) => {
  const result = await Conversation.deleteOne(owned(req));
  requireThat(result.deletedCount, 404, "Conversation unavailable.");
  res.sendStatus(204);
});
router.patch("/memories/:memory", async (req, res) => {
  const memory = await Memory.findOne({ owner: req.user.id, _id: req.params.memory });
  requireThat(memory, 404, "Memory unavailable.");
  memory.value = memoryValue(memory.kind, req.body?.value);
  await memory.save();
  res.json(memory);
});
router.delete("/memories/:memory", async (req, res) => {
  const result = await Memory.deleteOne({ owner: req.user.id, _id: req.params.memory });
  requireThat(result.deletedCount, 404, "Memory unavailable.");
  res.sendStatus(204);
});
router.post("/insights/:insight/dismiss", async (req, res) => {
  const result = await Insight.updateOne({ owner: req.user.id, _id: req.params.insight }, { $set: { dismissedAt: new Date() } });
  requireThat(result.matchedCount, 404, "Insight unavailable.");
  res.sendStatus(204);
});
router.post("/reminders/:task/dismiss", async (req, res) => {
  const result = await Task.updateOne({ owner: req.user.id, _id: req.params.task, reminderRaisedAt: { $ne: null } }, { $set: { reminderDismissedAt: new Date() } });
  requireThat(result.matchedCount, 404, "Reminder unavailable.");
  res.sendStatus(204);
});
router.patch("/tasks/:task", async (req, res) => {
  requireThat(typeof req.body?.completed === "boolean", 400, "Choose a completion state.");
  const filter = { owner: req.user.id, _id: req.params.task };
  await Task.updateOne({ ...filter, completedAt: req.body.completed ? null : { $ne: null } },
    { $set: { completedAt: req.body.completed ? new Date() : null } });
  const task = await Task.findOne(filter).lean();
  requireThat(task, 404, "Task unavailable.");
  res.json(task);
});
router.patch("/conversations/:chat/turns/:turn/feedback", async (req, res) => {
  requireThat(["up", "down", null].includes(req.body?.feedback), 400, "Invalid feedback.");
  const result = await Conversation.updateOne({ ...owned(req), "turns._id": req.params.turn },
    { $set: { "turns.$.feedback": req.body.feedback } });
  requireThat(result.matchedCount, 404, "Message unavailable.");
  res.sendStatus(204);
});
router.post("/conversations/:chat/proposals/:proposal", async (req, res) => {
  requireThat(["accepted", "rejected"].includes(req.body?.decision), 400, "Choose a decision.");
  res.json(await decide(req.user.id, req.params.chat, req.params.proposal, req.body.decision));
});

router.post("/conversations/:chat/messages", async (req, res) => {
  const { requestId, regenerate, message } = req.body || {};
  requireThat(typeof requestId === "string" && /^[\w-]{16,80}$/.test(requestId), 400, "Invalid request identifier.");
  requireThat(regenerate !== undefined ? id(regenerate) && message === undefined :
    typeof message === "string" && message.trim() && message.length <= 4000, 400, "Enter a message of up to 4,000 characters.");
  const filter = owned(req);
  await expireRun(filter);
  const prior = await Conversation.findOne(filter).lean();
  requireThat(prior, 404, "Conversation unavailable.");
  const previous = prior.turns.at(-1);
  const duplicate = prior.turns.find(t => t.requestId === requestId);
  if (duplicate) {
    requireThat(duplicate.status !== "running", 409, "This response is already being generated.");
    return res.type("application/x-ndjson").send(JSON.stringify({ type: "done", turn: duplicate }) + "\n");
  }
  requireThat(!prior.runId, 409, "A response is already running in this conversation.");
  requireThat(prior.turns.length < rules.maxTurns, 409, "Start a new conversation to continue. Your history is saved.");
  requireThat(!regenerate || String(previous?._id) === regenerate, 409, "Refresh before regenerating the latest reply.");
  requireThat(process.env.GROQ_API_KEY, 503, "ForgeAI needs a server-side Groq API key.");
  const question = regenerate ? previous.question : message.trim();
  const turnId = new mongoose.Types.ObjectId();
  const claim = { ...filter, runId: null, "turns.requestId": { $ne: requestId }, ["turns." + prior.turns.length]: { $exists: false } };
  const set = { runId: requestId, leaseUntil: new Date(Date.now() + 105000) };
  if (!prior.turns.length && prior.title === "New conversation") {
    claim.title = prior.title;
    set.title = question.replace(/\s+/g, " ").slice(0, 70);
  }
  await reserveQuota(req.user.id);
  const claimed = await Conversation.updateOne(claim, { $set: set,
    $push: { turns: { _id: turnId, requestId, question, status: "running" } } });
  requireThat(claimed.modifiedCount, 409, "The conversation changed. Refresh before sending again.");
  const running = { ...filter, runId: requestId, "turns._id": turnId };
  const controller = new AbortController();
  const cancel = () => controller.abort();
  res.on("close", cancel);
  if (res.destroyed) cancel();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; cancel(); }, 90000);
  let partial = "";
  const send = event => {
    if (!res.destroyed && !res.writableEnded) res.write(JSON.stringify(event) + "\n");
  };
  try {
    res.set({ "Content-Type": "application/x-ndjson; charset=utf-8", "X-Accel-Buffering": "no" });
    res.flushHeaders();
    send({ type: "start", id: turnId, title: set.title || prior.title });
    const result = await respond({ owner: req.user.id, chat: prior, question, signal: controller.signal,
      onReset() { partial = ""; send({ type: "reset" }); },
      onText(chunk) { partial += chunk; send({ type: "text", text: chunk }); } });
    controller.signal.throwIfAborted();
    const summary = summaryFor([...prior.turns, { question, answer: result.answer, status: "complete" }]);
    const changes = { summary, "turns.$.status": "complete" };
    for (const [key, value] of Object.entries(result)) changes["turns.$." + key] = value;
    const saved = await Conversation.findOneAndUpdate(running, { $set: changes, $unset: { runId: 1, leaseUntil: 1 } },
      { returnDocument: "after", projection: { turns: { $elemMatch: { _id: turnId } } } }).lean();
    requireThat(saved, 409, "Conversation changed before the reply could be saved.");
    send({ type: "done", turn: saved.turns[0] });
  } catch (error) {
    const status = controller.signal.aborted && !timedOut ? "stopped" : "failed";
    const message = timedOut ? "ForgeAI timed out. Please regenerate the response." :
      status === "stopped" ? "Generation stopped." : publicError(error).message;
    await Conversation.updateOne(running, { $set: { "turns.$.status": status, "turns.$.error": message, "turns.$.answer": partial },
      $unset: { runId: 1, leaseUntil: 1 } });
    send({ type: "error", message });
  } finally {
    clearTimeout(timer);
    res.off("close", cancel);
    res.end();
  }
});
router.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  const safe = publicError(error);
  res.status(safe.status).json({ message: safe.message });
});
module.exports = router;
