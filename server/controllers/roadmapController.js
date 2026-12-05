const User = require("../models/User");
const { generateCareerRoadmap, RoadmapGenerationError } = require("../services/generateCareerRoadmap");

const generateRoadmap = async (req, res) => {
  try {
    const user = await User.findById(req.user.id)
      .select("targetRole targetCompany timeline skills roadmap")
      .lean();
    if (!user) return res.status(404).json({ message: "Profile not found." });

    const targetRole = user.targetRole?.trim();
    if (!targetRole) {
      return res.status(400).json({ message: "Please set your target role in Profile first." });
    }
    const timeline = user.timeline ?? 12;
    if (!Number.isInteger(timeline) || timeline < 1 || timeline > 24) {
      return res.status(400).json({ message: "Please choose a valid roadmap timeline in Profile." });
    }

    const roadmap = await generateCareerRoadmap({
      targetRole,
      targetCompany: user.targetCompany?.trim() || "",
      timeline,
      skills: user.skills || [],
    });

    // A second generation or task edit may have finished while the AI was working.
    const saved = await User.updateOne(
      { _id: user._id, roadmap: user.roadmap ?? null },
      { $set: { roadmap: JSON.stringify(roadmap), roadmapProgress: 0, roadmapGeneratedAt: new Date() } }
    );
    if (!saved.matchedCount) {
      return res.status(409).json({ message: "Your saved roadmap changed during generation. Refresh the page to see the latest version." });
    }
    return res.status(200).json({ success: true, roadmap });
  } catch (error) {
    if (error instanceof RoadmapGenerationError) {
      return res.status(error.status).json({ message: error.message });
    }
    console.error("Roadmap generation failed", { name: error.name });
    return res.status(500).json({ message: "Could not save or load your roadmap. Please try again." });
  }
};

const getRoadmap = async (req, res) => {
  try {
    const user = await User.findById(req.user.id);

    if (!user.roadmap) {
      return res.status(200).json({ success: true, roadmap: null });
    }

    res.status(200).json({
      success: true,
      roadmap: JSON.parse(user.roadmap)
    });

  } catch (error) {
    res.status(500).json({ message: "Server error", error: error.message });
  }
};

const updateTask = async (req, res) => {
  try {
    const { monthIndex, taskIndex, completed } = req.body;

    // Input validation
    if (!Number.isInteger(monthIndex) || !Number.isInteger(taskIndex) || typeof completed !== "boolean") {
      return res.status(400).json({ message: "Invalid request. monthIndex, taskIndex (numbers) and completed (boolean) are required." });
    }

    const user = await User.findById(req.user.id);

    if (!user.roadmap) {
      return res.status(400).json({ message: "No roadmap found. Generate one first." });
    }

    const roadmap = JSON.parse(user.roadmap);

    // Bounds validation
    if (monthIndex < 0 || monthIndex >= roadmap.months.length) {
      return res.status(400).json({ message: `Invalid monthIndex: ${monthIndex}. Must be 0-${roadmap.months.length - 1}.` });
    }

    if (taskIndex < 0 || taskIndex >= roadmap.months[monthIndex].tasks.length) {
      return res.status(400).json({ message: `Invalid taskIndex: ${taskIndex}. Must be 0-${roadmap.months[monthIndex].tasks.length - 1}.` });
    }

    // Update the task
    const task = roadmap.months[monthIndex].tasks[taskIndex];
    if (completed && !task.completed) task.completedAt = new Date().toISOString();
    if (!completed) delete task.completedAt;
    task.completed = completed;

    // Calculate progress
    const totalTasks = roadmap.months.reduce(
      (sum, month) => sum + month.tasks.length, 0
    );
    const completedTasks = roadmap.months.reduce(
      (sum, month) => sum + month.tasks.filter(t => t.completed).length, 0
    );
    const progress = Math.round((completedTasks / totalTasks) * 100);

    const saved = await User.updateOne(
      { _id: req.user.id, roadmap: user.roadmap },
      { $set: { roadmap: JSON.stringify(roadmap), roadmapProgress: progress } }
    );
    if (!saved.matchedCount) return res.status(409).json({ message: "The roadmap changed. Refresh and try again." });

    res.status(200).json({
      success: true,
      progress,
      completedTasks,
      totalTasks
    });

  } catch (error) {
    res.status(500).json({ message: "Server error", error: error.message });
  }
};

module.exports = { generateRoadmap, getRoadmap, updateTask };