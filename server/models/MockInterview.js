const mongoose = require("mongoose");

const mockInterviewSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    role: {
      type: String,
      required: true,
    },
    company: {
      type: String,
    },
    difficulty: {
      type: String,
      required: true,
      enum: ["Beginner", "Intermediate", "Advanced"],
    },
    type: {
      type: String,
      required: true,
      enum: [...Object.keys(require("../services/interview/plan").tracks), "Behavioral"],
    },
    status: {
      type: String,
      enum: ["configured", "in_progress", "paused", "completed"],
      default: "in_progress",
    },
    config: mongoose.Schema.Types.Mixed,
    plan: mongoose.Schema.Types.Mixed,
    context: mongoose.Schema.Types.Mixed,
    report: mongoose.Schema.Types.Mixed,
    pendingQuestion: mongoose.Schema.Types.Mixed,
    rubricVersion: String,
    startKey: String,
    lease: String,
    leaseUntil: Date,
    deadline: Date,
    startedAt: Date,
    endedAt: Date,
    activeSince: Date,
    elapsedMs: { type: Number, default: 0 },
    receipts: [String],
    events: [{ _id: false, kind: String, at: Date }],
    questions: [
      {
        topic: String,
        round: String,
        difficulty: String,
        parentQuestionId: String,
        primary: Number,
        hint: String,
        problem: String,
        askedAt: Date,
        answeredAt: Date,
        skipped: Boolean,
        review: mongoose.Schema.Types.Mixed,
        speech: mongoose.Schema.Types.Mixed,
        code: mongoose.Schema.Types.Mixed,
        attempts: { type: Number, default: 0 },
        question: {
          type: String,
          required: true,
        },
        answer: {
          type: String,
          default: "",
        },
        evaluation: {
          type: String,
          default: "",
        },
        score: {
          type: Number,
          default: null,
        },
      },
    ],
    currentQuestionIndex: {
      type: Number,
      default: 0,
    },
    feedback: {
      overall: {
        type: String,
        default: "",
      },
      strengths: {
        type: [String],
        default: [],
      },
      weaknesses: {
        type: [String],
        default: [],
      },
      tips: {
        type: [String],
        default: [],
      },
      ratingBreakdown: {
        technicalKnowledge: {
          type: Number,
          default: 0,
        },
        communication: {
          type: Number,
          default: 0,
        },
        problemSolving: {
          type: Number,
          default: 0,
        },
      },
      idealAnswers: {
        type: [String],
        default: [],
      },
    },
    overallScore: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
    optimisticConcurrency: true,
  },
);

mockInterviewSchema.index({ user: 1, updatedAt: -1 });

mockInterviewSchema.index({ user: 1, status: 1, deadline: 1 });
mockInterviewSchema.index({ user: 1, _id: -1 });
mockInterviewSchema.index(
  { user: 1, startKey: 1 },
  { unique: true, partialFilterExpression: { startKey: { $type: "string" } } },
);

module.exports = mongoose.model("MockInterview", mockInterviewSchema);
