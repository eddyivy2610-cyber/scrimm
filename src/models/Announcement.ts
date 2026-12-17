import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

const AnnouncementSchema = new Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 140,
    },
    body: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1200,
    },
    category: {
      type: String,
      enum: ["update", "exam", "announcement"],
      default: "update",
    },
    audience: {
      type: String,
      enum: ["all", "students", "admins"],
      default: "all",
      index: true,
    },
    isPublished: {
      type: Boolean,
      default: true,
      index: true,
    },
    createdBy: {
      type: String,
      required: true,
    },
  },
  { timestamps: true }
);

AnnouncementSchema.index({ isPublished: 1, createdAt: -1 });

export type AnnouncementDocument = InferSchemaType<typeof AnnouncementSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const Announcement: Model<AnnouncementDocument> =
  (mongoose.models.Announcement as Model<AnnouncementDocument>) ||
  mongoose.model<AnnouncementDocument>("Announcement", AnnouncementSchema);
