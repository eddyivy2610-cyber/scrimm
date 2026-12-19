import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

export const SUPPORT_REPORT_CATEGORIES = [
  "exam_issue",
  "question_error",
  "account_login",
  "competition_leaderboard",
  "other",
] as const;
export type SupportReportCategory = (typeof SUPPORT_REPORT_CATEGORIES)[number];

export const SUPPORT_REPORT_STATUSES = ["open", "resolved", "dismissed"] as const;
export type SupportReportStatus = (typeof SUPPORT_REPORT_STATUSES)[number];

const SupportReportSchema = new Schema(
  {
    userId: {
      type: String,
      default: null,
      index: true,
    },
    senderName: {
      type: String,
      required: true,
      trim: true,
    },
    senderEmail: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },
    category: {
      type: String,
      enum: SUPPORT_REPORT_CATEGORIES,
      default: "other",
      index: true,
    },
    subject: {
      type: String,
      required: true,
      trim: true,
    },
    message: {
      type: String,
      required: true,
      trim: true,
    },
    status: {
      type: String,
      enum: SUPPORT_REPORT_STATUSES,
      default: "open",
      index: true,
    },
    adminNote: {
      type: String,
      default: "",
      trim: true,
    },
    resolvedBy: {
      type: String,
      default: null,
    },
    resolvedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

SupportReportSchema.index({ status: 1, createdAt: -1 });

export type SupportReportDocument = InferSchemaType<
  typeof SupportReportSchema
> & {
  _id: mongoose.Types.ObjectId;
};

export const SupportReport: Model<SupportReportDocument> =
  (mongoose.models.SupportReport as Model<SupportReportDocument>) ||
  mongoose.model<SupportReportDocument>("SupportReport", SupportReportSchema);
