import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";
import { OPTION_KEYS } from "@/models/Question";

const AiExplanationSchema = new Schema(
  {
    sourceHash: {
      type: String,
      required: true,
      index: true,
    },
    aiModel: {
      type: String,
      required: true,
      trim: true,
    },
    explanation: {
      type: String,
      required: true,
    },
    storedOption: {
      type: String,
      enum: OPTION_KEYS,
      required: true,
    },
    aiSuggestedOption: {
      type: String,
      enum: [...OPTION_KEYS, null],
      default: null,
    },
    disagreesWithStored: {
      type: Boolean,
      default: false,
      index: true,
    },
  },
  { timestamps: true }
);

AiExplanationSchema.index({ sourceHash: 1, aiModel: 1 }, { unique: true });

export type AiExplanationDocument = InferSchemaType<typeof AiExplanationSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const AiExplanation: Model<AiExplanationDocument> =
  (mongoose.models.AiExplanation as Model<AiExplanationDocument>) ||
  mongoose.model<AiExplanationDocument>("AiExplanation", AiExplanationSchema);
