const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");

const connectDB = require("./config/db");
const authRoutes = require("./routes/authRoutes");
const User = require("./models/User");
const userRoutes = require("./routes/userRoutes");
const resumeRoutes = require("./routes/resumeRoutes");
const aiRoutes = require("./routes/aiRoutes");
const skillGapRoutes = require("./routes/skillGapRoutes");
const roadmapRoutes = require("./routes/roadmapRoutes");
const interviewRoutes = require("./routes/interviewRoutes");
const automationRoutes = require("./routes/automationRoutes");

dotenv.config();

const { startCatalog } = require("./services/opportunities/catalog");
connectDB().then(() => {
  startCatalog();
  require("./services/opportunities/alerts").startAlerts();
});

const app = express();

app.use(cors());
app.use(express.json());

// Routes — all registered BEFORE app.listen()
app.use("/api/auth", authRoutes);
app.use("/api/user", userRoutes);
app.use("/api/resume", resumeRoutes);
app.use("/api/ai", aiRoutes);
app.use("/api/forgeai", require("./routes/forgeAIRoutes"));
app.use("/api/skill-gap", skillGapRoutes);
app.use("/api/roadmap", roadmapRoutes);
app.use("/api/interview", interviewRoutes);
app.use("/api/automation", automationRoutes);
app.use("/api/opportunities", require("./routes/opportunityRoutes"));

app.get("/", (req, res) => {
  res.send("PathForge API Running");
});

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});

module.exports = app;