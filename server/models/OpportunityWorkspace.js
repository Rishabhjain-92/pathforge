const mongoose = require("mongoose");
const { Schema } = mongoose;
const statuses = [
  "Saved",
  "Applied",
  "Application Under Review",
  "Shortlisted",
  "Interview Scheduled",
  "Offer Received",
  "Selected",
  "Rejected",
  "Withdrawn",
];
const owner = { type: Schema.Types.ObjectId, required: true, ref: "User", index: true };

const entry = new Schema(
  {
    owner,
    key: String,
    job: Schema.Types.Mixed,
    status: { type: String, enum: statuses, default: "Saved" },
    listingCheckedAt: Date,
    listingState: Schema.Types.Mixed,
    listingChanges: [{ _id: false, at: Date, read: Boolean, fields: [{ _id: false, label: String, from: String, to: String }] }],
    notes: { type: String, maxlength: 3000, default: "" },
    appliedAt: Date,
    interviewAt: Date,
    remindAt: Date,
    history: [{ _id: false, status: String, at: Date }],
  },
  { timestamps: true },
);
entry.index({ owner: 1, key: 1 }, { unique: true });
entry.index({ "job.board": 1, listingCheckedAt: 1 });
entry.index({ remindAt: 1 }, { sparse: true });

const preference = new Schema({
  owner: { ...owner, unique: true },
  history: [String],
  alert: { type: Schema.Types.Mixed, default: null },
  nextDigest: { type: Date, index: true },
});
const notice = new Schema(
  {
    owner,
    key: String,
    title: String,
    text: String,
    read: { type: Boolean, default: false },
    email: { type: String, default: "off" },
    retryAt: Date,
    expiresAt: { type: Date, expires: 0 },
  },
  { timestamps: true },
);
notice.index({ owner: 1, key: 1 }, { unique: true });
notice.index({ email: 1, retryAt: 1 });
const report = new Schema(
  { owner, key: String, reason: { type: String, maxlength: 1500 } },
  { timestamps: true },
);
report.index({ owner: 1, key: 1 }, { unique: true });

const savedCheck = new Schema({
  owner,
  key: { type: String, required: true },
  risk: String,
  score: Number,
  title: String,
  indicators: [String],
  source: String,
  reviewedAt: Date,
  expiresAt: { type: Date, expires: 0 },
});
savedCheck.index({ owner: 1, key: 1 }, { unique: true });
savedCheck.index({ owner: 1, reviewedAt: -1 });

module.exports = {
  SavedCheck: mongoose.model("OpportunitySavedCheck", savedCheck),
  statuses,
  Entry: mongoose.model("OpportunityEntry", entry),
  Preference: mongoose.model("OpportunityPreference", preference),
  Notice: mongoose.model("OpportunityNotice", notice),
  Report: mongoose.model("OpportunityReport", report),
};
