import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

const ImportIssueSchema = new Schema(
  {
    file: { type: String, required: true },
    index: { type: Number, required: true },
    code: {
      type: String,
      enum: [
        "missing_answer",
        "invalid_answer",
        "missing_prompt",
        "invalid_options",
        "missing_subject",
        "invalid_year",
        "duplicate_question",
        "broken_image",
        "missing_passage",
        "invalid_json",
      ],
      required: true,
    },
    message: { type: String, required: true },
    severity: {
      type: String,
      enum: ["error", "warning"],
      required: true,
    },
  },
  { _id: false }
);

const ImportBatchSchema = new Schema(
  {
    sourceDir: { type: String, required: true },
    dryRun: { type: Boolean, default: false },
    totalFiles: { type: Number, default: 0 },
    totalScanned: { type: Number, default: 0 },
    validCount: { type: Number, default: 0 },
    inserted: { type: Number, default: 0 },
    updated: { type: Number, default: 0 },
    unchanged: { type: Number, default: 0 },
    skipped: { type: Number, default: 0 },
    passagesUpserted: { type: Number, default: 0 },
    issues: { type: [ImportIssueSchema], default: [] },
  },
  { timestamps: true }
);

export type ImportBatchDocument = InferSchemaType<typeof ImportBatchSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const ImportBatch: Model<ImportBatchDocument> =
  (mongoose.models.ImportBatch as Model<ImportBatchDocument>) ||
  mongoose.model<ImportBatchDocument>("ImportBatch", ImportBatchSchema);
