import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

const RateLimitSchema = new Schema(
  {
    key: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    count: {
      type: Number,
      required: true,
      default: 0,
    },
    resetAt: {
      type: Date,
      required: true,
      index: { expires: 0 },
    },
  },
  { timestamps: false }
);

export type RateLimitDocument = InferSchemaType<typeof RateLimitSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const RateLimit: Model<RateLimitDocument> =
  (mongoose.models.RateLimit as Model<RateLimitDocument>) ||
  mongoose.model<RateLimitDocument>("RateLimit", RateLimitSchema);
