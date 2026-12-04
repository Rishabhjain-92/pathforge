const mongoose = require("mongoose");

const schema = new mongoose.Schema({
  _id: String,
  count: { type: Number, required: true },
  expiresAt: { type: Date, expires: 0, required: true }
}, { versionKey: false });

module.exports = mongoose.model("OpportunityMatchUsage", schema);
