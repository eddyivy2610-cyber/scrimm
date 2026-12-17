import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

const PassageSchema = new Schema(
  {
    sourceKey: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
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
    title: {
      type: String,
      default: "",
      trim: true,
    },
    body: {
      type: String,
      required: true,
    },
  },
  { timestamps: true }
);

export type PassageDocument = InferSchemaType<typeof PassageSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const Passage: Model<PassageDocument> =
  (mongoose.models.Passage as Model<PassageDocument>) ||
  mongoose.model<PassageDocument>("Passage", PassageSchema);
