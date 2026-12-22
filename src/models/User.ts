import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

const UserSchema = new Schema(
  {
    fullName: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    displayName: {
      type: String,
      required: true,
      trim: true,
    },
    avatarUrl: {
      type: String,
      default: null,
      trim: true,
    },
    role: {
      type: String,
      enum: ["candidate", "admin"],
      default: "candidate",
    },
    adminRole: {
      type: String,
      enum: [
        "super_admin",
        "academic_admin",
        "examination_admin",
        "moderator",
        "analyst",
        null,
      ],
      default: null,
    },
    accountStatus: {
      type: String,
      enum: ["active", "suspended"],
      default: "active",
      index: true,
    },
    suspendedReason: {
      type: String,
      default: "",
    },
    consentAcceptedAt: {
      type: Date,
      required: true,
    },
    emailVerified: {
      type: Boolean,
      default: false,
    },
    googleId: {
      type: String,
      default: null,
      sparse: true,
      unique: true,
    },
    emailVerificationTokenHash: {
      type: String,
      default: null,
      select: false,
    },
    emailVerificationExpiresAt: {
      type: Date,
      default: null,
      select: false,
    },
    phone: {
      type: String,
      default: "",
      trim: true,
    },
    field: {
      type: String,
      enum: ["science", "arts", "commercial", null],
      default: null,
    },
    subjectCombination: {
      type: [String],
      default: [],
    },
    targetScore: {
      type: Number,
      min: 0,
      max: 400,
      default: null,
    },
    leaderboardOptOut: {
      type: Boolean,
      default: false,
    },
    emailUpdatesConsent: {
      type: Boolean,
      default: false,
    },
    emailUpdatesPromptedAt: {
      type: Date,
      default: null,
    },
    bookmarkedQuestionIds: {
      type: [String],
      default: [],
    },
    readNotificationIds: {
      type: [String],
      default: [],
    },
    passwordResetTokenHash: {
      type: String,
      default: null,
      select: false,
    },
    passwordResetExpiresAt: {
      type: Date,
      default: null,
      select: false,
    },
    failedLoginAttempts: {
      type: Number,
      default: 0,
      select: false,
    },
    lockoutUntil: {
      type: Date,
      default: null,
      select: false,
    },
    tokenVersion: {
      type: Number,
      default: 0,
    },
  },
  { timestamps: true }
);

export type UserDocument = InferSchemaType<typeof UserSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const User: Model<UserDocument> =
  (mongoose.models.User as Model<UserDocument>) ||
  mongoose.model<UserDocument>("User", UserSchema);
