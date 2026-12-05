const mongoose = require("mongoose");

// Aggregate discovery traffic only; search text and account IDs are never stored here.
module.exports = mongoose.model("OpportunitySearchDay", new mongoose.Schema({
  _id: String,
  searches: Number,
  emptySearches: Number,
  indiaEntryLevelOpenings: Number,
  expiresAt: { type: Date, expires: 0 },
}, { versionKey: false }));
