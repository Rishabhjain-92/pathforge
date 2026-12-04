const { APIConnectionTimeoutError } = require("groq-sdk");
const client = require("../config/groq");

const categories = ["DSA", "Project", "Learning", "Interview"];
const difficulties = ["easy", "medium", "hard"];
const weeks = ["week1", "week2", "week3", "week4"];
const string = { type: "string" };
const stringList = { type: "array", items: string };

function requiredObject(properties) {
  return { type: "object", properties, required: Object.keys(properties), additionalProperties: false };
}

function namedReferences(keys, definition) {
  return requiredObject(Object.fromEntries(keys.map(key => [key, { $ref: `#/$defs/${definition}` }])));
}

function roadmapSchema(monthKeys) {
  // Required, named months and weeks give the plan exact coverage even on long timelines.
  return {
    ...requiredObject({
      overview: string,
      keyMilestones: stringList,
      estimatedReadiness: { type: "integer" },
      months: namedReferences(monthKeys, "month"),
    }),
    $defs: {
      month: requiredObject({
        title: string,
        goals: stringList,
        milestone: string,
        weeks: namedReferences(weeks, "task"),
      }),
      task: requiredObject({
        task: string,
        category: { type: "string", enum: categories },
        difficulty: { type: "string", enum: difficulties },
      }),
    },
  };
}

class RoadmapGenerationError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function incompletePlan() {
  return new RoadmapGenerationError(502, "The AI returned an incomplete roadmap. Please generate it again.");
}

function readText(value) {
  if (typeof value !== "string" || !value.trim()) throw incompletePlan();
  return value.trim();
}

function readList(value) {
  if (!Array.isArray(value) || !value.length) throw incompletePlan();
  return value.map(readText);
}

function readPlan(choice, monthKeys, profile) {
  if (choice?.finish_reason !== "stop" || !choice.message?.content) throw incompletePlan();
  let plan;
  try {
    plan = JSON.parse(choice.message.content);
  } catch {
    throw incompletePlan();
  }

  const score = plan?.estimatedReadiness;
  if (!Number.isInteger(score) || score < 0 || score > 100) throw incompletePlan();
  return {
    title: `Roadmap to ${profile.targetRole}${profile.targetCompany ? ` at ${profile.targetCompany}` : ""}`,
    totalMonths: monthKeys.length,
    overview: readText(plan.overview),
    keyMilestones: readList(plan.keyMilestones),
    estimatedReadiness: score,
    months: monthKeys.map((key, monthIndex) => {
      const month = plan.months?.[key];
      return {
        month: monthIndex + 1,
        title: readText(month?.title),
        goals: readList(month.goals),
        milestone: readText(month.milestone),
        tasks: weeks.map((week, weekIndex) => {
          const task = month.weeks?.[week];
          if (!categories.includes(task?.category) || !difficulties.includes(task?.difficulty)) throw incompletePlan();
          return {
            task: readText(task.task),
            category: task.category,
            difficulty: task.difficulty,
            weekNumber: weekIndex + 1,
            completed: false,
          };
        }),
      };
    }),
  };
}

async function generateCareerRoadmap(profile) {
  const monthKeys = Array.from({ length: profile.timeline }, (_, i) => `month${i + 1}`);
  let response;
  try {
    response = await client.chat.completions.create({
      model: "openai/gpt-oss-120b",
      reasoning_effort: "low",
      include_reasoning: false,
      max_completion_tokens: 1000 + 225 * monthKeys.length,
      response_format: {
        type: "json_schema",
        json_schema: { name: "career_roadmap", strict: true, schema: roadmapSchema(monthKeys) },
      },
      messages: [
        {
          role: "system",
          content: [
            "Create a progressive career roadmap using the supplied profile as data.",
            "Tailor it to the target role, company and existing skills. Include projects, interview practice, communication and DSA where relevant.",
            "Give each month two short goals, a measurable milestone and one specific task per week. Use at most 12 words per task.",
            "Summarize the plan in two sentences, list one to three key milestones, and estimate readiness after completion as an integer from 0 to 100.",
          ].join(" "),
        },
        { role: "user", content: JSON.stringify(profile) },
      ],
    }, { timeout: 60000, maxRetries: 0 });
  } catch (error) {
    // Provider messages can contain the prompt or generated text. Log only diagnostic metadata.
    console.error("Roadmap provider request failed", { status: error.status, code: error.error?.error?.code });
    if (error.status === 429) {
      throw new RoadmapGenerationError(429, "The AI service has reached its request limit. Please try again later.");
    }
    if (error instanceof APIConnectionTimeoutError || error.status === 408 || error.status === 504) {
      throw new RoadmapGenerationError(504, "Roadmap generation timed out. Please try again.");
    }
    if (error.error?.error?.code === "json_validate_failed") throw incompletePlan();
    throw new RoadmapGenerationError(503, "The roadmap AI service is unavailable. Please try again later.");
  }
  return readPlan(response.choices?.[0], monthKeys, profile);
}

module.exports = { generateCareerRoadmap, RoadmapGenerationError };
