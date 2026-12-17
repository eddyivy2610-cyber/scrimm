import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

export const EXAM_CATEGORIES = ["subject", "full_mock"] as const;
export type ExamCategory = (typeof EXAM_CATEGORIES)[number];

export const RANKED_EXAM_STATUSES = [
  "draft",
  "scheduled",
  "open",
  "closed",
  "published",
  "cancelled",
] as const;
export type RankedExamStatus = (typeof RANKED_EXAM_STATUSES)[number];

const RankedExamSchema = new Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      default: "",
      trim: true,
    },
    category: {
      type: String,
      enum: EXAM_CATEGORIES,
      required: true,
      index: true,
    },
    subject: {
      type: String,
      default: null,
      trim: true,
      index: true,
    },
    subjects: {
      type: [String],
      default: [],
    },
    questionHashes: {
      type: [String],
      required: true,
      default: [],
    },
    totalQuestions: {
      type: Number,
      required: true,
      min: 1,
    },
    durationMinutes: {
      type: Number,
      required: true,
      min: 5,
      max: 240,
    },
    totalMarks: {
      type: Number,
      required: true,
      default: 100,
    },
    weekKey: {
      type: String,
      default: "",
      index: true,
    },
    status: {
      type: String,
      enum: RANKED_EXAM_STATUSES,
      default: "draft",
      index: true,
    },
    rankingEligible: {
      type: Boolean,
      default: true,
    },
    openAt: {
      type: Date,
      required: true,
    },
    closeAt: {
      type: Date,
      required: true,
    },
    createdBy: {
      type: String,
      required: true,
    },
  },
  { timestamps: true }
);

RankedExamSchema.index({ category: 1, subject: 1, status: 1 });

export type RankedExamDocument = InferSchemaType<typeof RankedExamSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const RankedExam: Model<RankedExamDocument> =
  (mongoose.models.RankedExam as Model<RankedExamDocument>) ||
  mongoose.model<RankedExamDocument>("RankedExam", RankedExamSchema);
