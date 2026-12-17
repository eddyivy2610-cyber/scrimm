import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

export const SUBMISSION_JOB_STATUSES = [
  "queued",
  "processing",
  "completed",
  "failed",
] as const;
export type SubmissionJobStatus = (typeof SUBMISSION_JOB_STATUSES)[number];

const SubmissionJobSchema = new Schema(
  {
    attemptId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    userId: {
      type: String,
      required: true,
      index: true,
    },
    rankedExamId: {
      type: String,
      default: null,
      index: true,
    },
    status: {
      type: String,
      enum: SUBMISSION_JOB_STATUSES,
      default: "queued",
      index: true,
    },
    queuedAt: {
      type: Date,
      required: true,
      index: true,
    },
    startedAt: {
      type: Date,
      default: null,
    },
    completedAt: {
      type: Date,
      default: null,
    },
    attempts: {
      type: Number,
      default: 0,
    },
    lastError: {
      type: String,
      default: "",
    },
  },
  { timestamps: true }
);

SubmissionJobSchema.index({ status: 1, queuedAt: 1 });

export type SubmissionJobDocument = InferSchemaType<
  typeof SubmissionJobSchema
> & {
  _id: mongoose.Types.ObjectId;
};

export const SubmissionJob: Model<SubmissionJobDocument> =
  (mongoose.models.SubmissionJob as Model<SubmissionJobDocument>) ||
  mongoose.model<SubmissionJobDocument>("SubmissionJob", SubmissionJobSchema);
