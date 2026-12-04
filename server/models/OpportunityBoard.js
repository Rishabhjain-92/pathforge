const mongoose = require("mongoose");

// One compact snapshot per employer. Publishing a new snapshot also retires closed jobs atomically.
const schema = new mongoose.Schema({
  _id: String,
  jobs: { type: [mongoose.Schema.Types.Mixed], default: [] },
  checkedAt: Date,
  retryAt: Date,
  lease: String,
  failedAt: Date
}, { versionKey: false });

module.exports = mongoose.model("OpportunityBoard", schema);
