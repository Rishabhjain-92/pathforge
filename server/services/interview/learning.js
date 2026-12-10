const { createHash } = require("node:crypto");
const User = require("../../models/User");
const { Task } = require("../../models/ForgeAI");
const { json, terms } = require("../forgeai/intelligence");
const { requireThat } = require("../forgeai/errors");

async function preview(owner, task) {
  const user = await User.findById(owner).select("roadmap").lean();
  const plan = json(user?.roadmap);
  const months = Array.isArray(plan?.months) ? plan.months : [];
  if (!months.length) return { available: false };
  const generic = new Set([
    "practise",
    "practice",
    "revise",
    "review",
    "topic",
    "using",
    "learning",
    "explain",
    "implement",
    "build",
    "describe",
    "design",
  ]);
  const words = terms(task.topic + " " + task.title).filter((w) => !generic.has(w));
  const topicWords = terms(task.topic).filter((w) => !generic.has(w));
  const rows = months.flatMap((m, index) =>
    (m.tasks || []).map((t) => {
      const tokens = new Set(terms(t.task || ""));
      const overlap = words.filter((w) => tokens.has(w)).length;
      const relevant = overlap >= 2 || (topicWords.length > 0 && topicWords.every((w) => tokens.has(w)));
      return { ...t, month: index + 1, overlap, relevant };
    }),
  );
  const exact = rows.find((t) => t.task?.toLowerCase() === task.title.toLowerCase());
  const related = rows.filter((t) => t.relevant && !t.completed).sort((a, b) => b.overlap - a.overlap)[0];
  const month = (exact || related || rows.find((t) => !t.completed))?.month || months.length;
  return {
    available: true,
    version: createHash("sha256").update(user.roadmap).digest("hex"),
    month,
    week: related?.weekNumber || 1,
    title: task.title,
    existing: exact?.task || related?.task || null,
    completed: exact?.completed || false,
  };
}
async function addToRoadmap(owner, task, version) {
  const proposal = await preview(owner, task);
  if (proposal.existing?.toLowerCase() === task.title.toLowerCase()) return proposal;
  requireThat(
    proposal.available && proposal.version === version,
    409,
    "Your roadmap changed. Preview the proposed task again.",
  );
  if (proposal.existing) return proposal;
  const user = await User.findById(owner).select("roadmap").lean();
  requireThat(
    user?.roadmap && createHash("sha256").update(user.roadmap).digest("hex") === version,
    409,
    "Preview the updated roadmap.",
  );
  const plan = json(user.roadmap);
  const month = plan.months[proposal.month - 1];
  requireThat(month.tasks.length < 40, 409, "This month is full. Create a separate practice task instead.");
  month.tasks.push({
    task: task.title,
    weekNumber: proposal.week,
    difficulty: "medium",
    category: "Interview",
    completed: false,
  });
  const tasks = plan.months.flatMap((m) => m.tasks);
  const write = await User.updateOne(
    { _id: owner, roadmap: user.roadmap },
    {
      $set: {
        roadmap: JSON.stringify(plan),
        roadmapProgress: Math.round((100 * tasks.filter((t) => t.completed).length) / tasks.length),
      },
    },
  );
  requireThat(write.matchedCount, 409, "Your roadmap changed. Preview again.");
  return proposal;
}
async function saveTask(owner, session, index, title, due) {
  const id = createHash("sha256").update([owner, session, index].join("/")).digest("hex").slice(0, 24);
  await Task.updateOne(
    { _id: id, owner },
    { $setOnInsert: { title, due: new Date(due + "T00:00:00Z") } },
    { upsert: true },
  );
}
module.exports = { preview, addToRoadmap, saveTask };
