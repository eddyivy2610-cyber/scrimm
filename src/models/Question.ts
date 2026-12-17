import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

export const OPTION_KEYS = ["A", "B", "C", "D"] as const;
export type OptionKey = (typeof OPTION_KEYS)[number];

const QuestionOptionsSchema = new Schema(
  {
    A: { type: String, required: true },
    B: { type: String, required: true },
    C: { type: String, required: true },
    D: { type: String, required: true },
  },
  { _id: false }
);

const QuestionSchema = new Schema(
  {
    sourceHash: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    sourceId: {
      type: String,
      index: true,
      sparse: true,
    },
    sourceFile: {
      type: String,
      required: true,
    },
    subject: {
      type: String,
      required: true,
      index: true,
      trim: true,
    },
    year: {
      type: Number,
      required: true,
      index: true,
    },
    examBody: {
      type: String,
      default: "JAMB",
      trim: true,
    },
    topic: {
      type: String,
      default: "",
      trim: true,
    },
    difficulty: {
      type: String,
      enum: ["easy", "medium", "hard"],
      default: "medium",
      index: true,
    },
    questionType: {
      type: String,
      enum: ["objective", "comprehension", "cloze"],
      default: "objective",
    },
    passageId: {
      type: Schema.Types.ObjectId,
      ref: "Passage",
      default: null,
      index: true,
    },
    instruction: {
      type: String,
      default: "",
    },
    prompt: {
      type: String,
      required: true,
    },
    imageUrl: {
      type: String,
      default: null,
    },
    options: {
      type: QuestionOptionsSchema,
      required: true,
    },
    // Defense-in-depth: excluded by default so mock exam queries never leak answers.
    correctOption: {
      type: String,
      enum: OPTION_KEYS,
      required: true,
      select: false,
    },
    explanation: {
      type: String,
      default: "",
      select: false,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    aiFlagged: {
      type: Boolean,
      default: false,
      index: true,
    },
    aiFlagReason: {
      type: String,
      default: "",
    },
    aiSuggestedOption: {
      type: String,
      enum: [...OPTION_KEYS, null],
      default: null,
    },
  },
  { timestamps: true }
);

QuestionSchema.index({ subject: 1, year: 1, isActive: 1 });

export type QuestionDocument = InferSchemaType<typeof QuestionSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const Question: Model<QuestionDocument> =
  (mongoose.models.Question as Model<QuestionDocument>) ||
  mongoose.model<QuestionDocument>("Question", QuestionSchema);
