import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";
import { OPTION_KEYS } from "@/models/Question";

export const FLAG_STATUSES = ["open", "resolved", "dismissed"] as const;
export type FlagStatus = (typeof FLAG_STATUSES)[number];

const QuestionFlagSchema = new Schema(
  {
    sourceHash: {
      type: String,
      required: true,
      index: true,
    },
    subject: {
      type: String,
      required: true,
      trim: true,
    },
    year: {
      type: Number,
      required: true,
    },
    storedOption: {
      type: String,
      enum: OPTION_KEYS,
      required: true,
    },
    aiSuggestedOption: {
      type: String,
      enum: OPTION_KEYS,
      required: true,
    },
    aiModel: {
      type: String,
      required: true,
      trim: true,
    },
    aiExcerpt: {
      type: String,
      default: "",
    },
    status: {
      type: String,
      enum: FLAG_STATUSES,
      default: "open",
      index: true,
    },
    resolvedBy: {
      type: String,
      default: null,
    },
    resolutionNote: {
      type: String,
      default: "",
    },
    resolvedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

QuestionFlagSchema.index({ sourceHash: 1, status: 1 });

export type QuestionFlagDocument = InferSchemaType<typeof QuestionFlagSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const QuestionFlag: Model<QuestionFlagDocument> =
  (mongoose.models.QuestionFlag as Model<QuestionFlagDocument>) ||
  mongoose.model<QuestionFlagDocument>("QuestionFlag", QuestionFlagSchema);
