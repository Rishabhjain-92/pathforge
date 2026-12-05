const mongoose = require("mongoose");
const { Schema } = mongoose;
const owner = { type: Schema.Types.ObjectId, ref: "User", required: true };
const options = { timestamps: true, versionKey: false };

// A bounded conversation is one document so message claims, completion and deletion are atomic.
const proposal = new Schema({
  kind: { type: String, required: true },
  label: String, reason: String, change: Schema.Types.Mixed, version: String,
  status: { type: String, enum: ["pending", "accepted", "rejected"], default: "pending" },
  decidedAt: Date,
});
const turn = new Schema({
  requestId: { type: String, required: true },
  question: { type: String, maxlength: 4000, required: true },
  answer: { type: String, maxlength: 12000, default: "" },
  status: { type: String, enum: ["running", "complete", "stopped", "failed"], required: true },
  feedback: { type: String, enum: ["up", "down", null], default: null },
  error: String, cards: [Schema.Types.Mixed], proposals: [proposal],
  references: [{ _id: false, id: String, label: String, detail: String, at: Date }],
  sources: [String], createdAt: { type: Date, default: Date.now },
});
const conversation = new Schema({
  owner, title: { type: String, maxlength: 90, default: "New conversation" },
  summary: { type: String, default: "" }, turns: [turn], runId: String, leaseUntil: Date,
}, options);
conversation.index({ owner: 1, updatedAt: -1, _id: -1 });
conversation.index({ owner: 1, title: "text", summary: "text" });

const memory = new Schema({
  owner, kind: { type: String, enum: ["preference", "decision", "studyMinutes", "deadline"], required: true },
  value: { type: String, required: true, maxlength: 240 }, singleton: String,
}, options);
memory.index({ owner: 1, updatedAt: -1 });
memory.index({ owner: 1, singleton: 1 }, { unique: true, partialFilterExpression: { singleton: { $type: "string" } } });

const task = new Schema({
  owner, title: { type: String, maxlength: 240, required: true }, due: Date, completedAt: Date, reminderRaisedAt: Date, reminderDismissedAt: Date,
}, options);
task.index({ owner: 1, completedAt: 1, due: 1 });

task.index({ reminderRaisedAt: 1, completedAt: 1, due: 1 });
const insight = new Schema({
  owner, key: { type: String, required: true }, text: String, dismissedAt: Date,
  createdAt: { type: Date, default: Date.now },
});
insight.index({ owner: 1, key: 1 }, { unique: true });
const project = new Schema({
  owner, title: { type: String, required: true, maxlength: 100 },
  contribution: { type: String, required: true, maxlength: 1200 },
  repository: String, demo: String,
  files: [{ _id: false, name: String, excerpt: String }],
}, options);
project.index({ owner: 1, updatedAt: -1 });
const usage = new Schema({ _id: String, count: Number, expiresAt: { type: Date, expires: 0 } });
module.exports = {
  Project: mongoose.model("ForgeProject", project),
  Conversation: mongoose.model("ForgeConversation", conversation),
  Memory: mongoose.model("ForgeMemory", memory),
  Task: mongoose.model("ForgeLearningTask", task),
  Insight: mongoose.model("ForgeInsight", insight),
  Usage: mongoose.model("ForgeUsage", usage),
};
