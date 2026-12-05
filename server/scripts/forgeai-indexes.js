// Additive, safe to run again when production disables Mongoose automatic index creation.
require("dotenv").config();
const mongoose = require("mongoose");
const models = require("../models/ForgeAI");
const Interview = require("../models/MockInterview");

async function main() {
  await mongoose.connect(process.env.MONGO_URI, { autoIndex: false });
  try {
    for (const model of [...Object.values(models), Interview]) await model.createIndexes();
    console.log("ForgeAI indexes are ready.");
  } finally {
    await mongoose.disconnect();
  }
}
main().catch(e => { console.error("ForgeAI index setup failed:", e.name, e.code || ""); process.exitCode = 1; });
