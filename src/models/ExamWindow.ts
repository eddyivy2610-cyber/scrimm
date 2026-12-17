import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

export const SITTING_TYPES = ["morning", "evening"] as const;
export type SittingType = (typeof SITTING_TYPES)[number];

export const WINDOW_STATUSES = [
  "scheduled",
  "open",
  "closed",
  "cancelled",
] as const;
export type WindowStatus = (typeof WINDOW_STATUSES)[number];

const ExamWindowSchema = new Schema(
  {
    rankedExamId: {
      type: Schema.Types.ObjectId,
      ref: "RankedExam",
      required: true,
      index: true,
    },
    sitting: {
      type: String,
      enum: SITTING_TYPES,
      required: true,
    },
    opensAt: {
      type: Date,
      required: true,
    },
    latestStartAt: {
      type: Date,
      required: true,
    },
    closesAt: {
      type: Date,
      required: true,
    },
    status: {
      type: String,
      enum: WINDOW_STATUSES,
      default: "scheduled",
      index: true,
    },
  },
  { timestamps: true }
);

ExamWindowSchema.index({ rankedExamId: 1, sitting: 1 }, { unique: true });

export type ExamWindowDocument = InferSchemaType<typeof ExamWindowSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const ExamWindow: Model<ExamWindowDocument> =
  (mongoose.models.ExamWindow as Model<ExamWindowDocument>) ||
  mongoose.model<ExamWindowDocument>("ExamWindow", ExamWindowSchema);
