import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";
import { EXAM_CATEGORIES } from "@/models/RankedExam";
import { SITTING_TYPES } from "@/models/ExamWindow";

export const ATTEMPT_STATUSES = [
  "in_progress",
  "submitted",
  "auto_submitted",
  "invalidated",
  "cancelled",
] as const;
export type AttemptStatus = (typeof ATTEMPT_STATUSES)[number];

const SubjectBreakdownSchema = new Schema(
  {
    subject: { type: String, required: true },
    correct: { type: Number, required: true, default: 0 },
    total: { type: Number, required: true, default: 0 },
    scoreOutOf100: { type: Number, required: true, default: 0 },
  },
  { _id: false }
);

const InvalidationSchema = new Schema(
  {
    invalidatedAt: { type: Date, required: true },
    invalidatedBy: { type: String, required: true },
    reason: { type: String, required: true },
  },
  { _id: false }
);

const ExamAttemptSchema = new Schema(
  {
    userId: {
      type: String,
      required: true,
      index: true,
    },
    mode: {
      type: String,
      enum: ["mock", "ranked"],
      required: true,
      index: true,
    },
    category: {
      type: String,
      enum: EXAM_CATEGORIES,
      required: true,
      index: true,
    },
    field: {
      type: String,
      enum: ["science", "arts", "commercial", null],
      default: null,
    },
    subjects: {
      type: [String],
      required: true,
      default: [],
    },
    rankedExamId: {
      type: String,
      default: null,
      index: true,
    },
    windowId: {
      type: String,
      default: null,
    },
    sitting: {
      type: String,
      enum: [...SITTING_TYPES, null],
      default: null,
    },
    isOfficial: {
      type: Boolean,
      default: false,
      index: true,
    },
    activeSessionToken: {
      type: String,
      required: true,
    },
    questionHashes: {
      type: [String],
      required: true,
      default: [],
    },
    answers: {
      type: Schema.Types.Mixed,
      default: {},
    },
    startedAt: {
      type: Date,
      required: true,
    },
    deadlineAt: {
      type: Date,
      required: true,
      index: true,
    },
    submittedAt: {
      type: Date,
      default: null,
      index: true,
    },
    status: {
      type: String,
      enum: ATTEMPT_STATUSES,
      default: "in_progress",
      index: true,
    },
    score: {
      type: Number,
      default: 0,
    },
    maxScore: {
      type: Number,
      default: 400,
    },
    percentage: {
      type: Number,
      default: 0,
    },
    timeTakenSeconds: {
      type: Number,
      default: 0,
    },
    subjectBreakdown: {
      type: [SubjectBreakdownSchema],
      default: [],
    },
    rankingEligible: {
      type: Boolean,
      default: true,
      index: true,
    },
    invalidation: {
      type: InvalidationSchema,
      default: null,
    },
    tabSwitchCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    flaggedReason: {
      type: String,
      default: null,
    },
  },
  { timestamps: true }
);

// Enforces one official attempt per user per ranked examination across all sittings.
ExamAttemptSchema.index(
  { rankedExamId: 1, userId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      isOfficial: true,
      rankedExamId: { $type: "string" },
    },
  }
);

ExamAttemptSchema.index({ userId: 1, status: 1, createdAt: -1 });
ExamAttemptSchema.index({ category: 1, status: 1, rankingEligible: 1 });

export type ExamAttemptDocument = InferSchemaType<typeof ExamAttemptSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const ExamAttempt: Model<ExamAttemptDocument> =
  (mongoose.models.ExamAttempt as Model<ExamAttemptDocument>) ||
  mongoose.model<ExamAttemptDocument>("ExamAttempt", ExamAttemptSchema);
