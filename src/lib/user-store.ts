import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  hashPassword,
  hashResetToken,
  verifyPassword,
  type UserRole,
} from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";

export type StudyField = "science" | "arts" | "commercial";

export interface PublicUser {
  id: string;
  fullName: string;
  email: string;
  displayName: string;
  role: UserRole;
  phone: string;
  field: StudyField | null;
  subjectCombination: string[];
  targetScore: number | null;
  leaderboardOptOut: boolean;
  bookmarkedQuestionIds: string[];
  createdAt: string;
}

interface StoredDevUser extends PublicUser {
  passwordHash: string;
  consentAcceptedAt: string;
  passwordResetTokenHash: string | null;
  passwordResetExpiresAt: string | null;
}

function isDbConfigured(): boolean {
  return Boolean(process.env.MONGODB_URI && process.env.MONGODB_URI.trim());
}

function ensureDevFallbackAllowed() {
  if (!isDbConfigured() && process.env.NODE_ENV === "production") {
    throw new Error("MONGODB_URI is required in production.");
  }
}

function getDevStorePath(): string {
  return path.resolve(/*turbopackIgnore: true*/ process.cwd(), ".next", "dev-users.json");
}

function readDevUsers(): StoredDevUser[] {
  const filePath = getDevStorePath();
  if (!fs.existsSync(/*turbopackIgnore: true*/ filePath)) {
    return [];
  }
  try {
    const raw = fs.readFileSync(/*turbopackIgnore: true*/ filePath, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredDevUser[]) : [];
  } catch {
    return [];
  }
}

function writeDevUsers(users: StoredDevUser[]): void {
  const filePath = getDevStorePath();
  const dir = path.dirname(filePath);
  if (!fs.existsSync(/*turbopackIgnore: true*/ dir)) {
    fs.mkdirSync(/*turbopackIgnore: true*/ dir, { recursive: true });
  }
  fs.writeFileSync(/*turbopackIgnore: true*/ filePath, JSON.stringify(users, null, 2), "utf8");
}

function sanitizeDevUser(u: StoredDevUser): PublicUser {
  return {
    id: u.id,
    fullName: u.fullName,
    email: u.email,
    displayName: u.displayName,
    role: u.role,
    phone: u.phone,
    field: u.field,
    subjectCombination: u.subjectCombination,
    targetScore: u.targetScore,
    leaderboardOptOut: u.leaderboardOptOut,
    bookmarkedQuestionIds: u.bookmarkedQuestionIds,
    createdAt: u.createdAt,
  };
}

function sanitizeMongoUser(doc: {
  _id: unknown;
  fullName: string;
  email: string;
  displayName: string;
  role: string;
  phone?: string | null;
  field?: string | null;
  subjectCombination?: string[];
  targetScore?: number | null;
  leaderboardOptOut?: boolean;
  bookmarkedQuestionIds?: string[];
  createdAt?: Date;
}): PublicUser {
  return {
    id: String(doc._id),
    fullName: doc.fullName,
    email: doc.email,
    displayName: doc.displayName,
    role: doc.role === "admin" ? "admin" : "candidate",
    phone: doc.phone ?? "",
    field:
      doc.field === "science" || doc.field === "arts" || doc.field === "commercial"
        ? doc.field
        : null,
    subjectCombination: Array.isArray(doc.subjectCombination)
      ? doc.subjectCombination
      : [],
    targetScore: typeof doc.targetScore === "number" ? doc.targetScore : null,
    leaderboardOptOut: Boolean(doc.leaderboardOptOut),
    bookmarkedQuestionIds: Array.isArray(doc.bookmarkedQuestionIds)
      ? doc.bookmarkedQuestionIds
      : [],
    createdAt: doc.createdAt ? new Date(doc.createdAt).toISOString() : new Date().toISOString(),
  };
}

export async function createUserAccount(input: {
  fullName: string;
  email: string;
  password: string;
  displayName: string;
}): Promise<PublicUser> {
  ensureDevFallbackAllowed();
  const normalizedEmail = input.email.trim().toLowerCase();
  const passwordHash = hashPassword(input.password);
  const now = new Date();

  if (isDbConfigured()) {
    await connectDB();
    const existing = await User.findOne({ email: normalizedEmail }).lean();
    if (existing) {
      throw new Error("EMAIL_TAKEN");
    }
    const created = await User.create({
      fullName: input.fullName.trim(),
      email: normalizedEmail,
      passwordHash,
      displayName: input.displayName.trim(),
      role: "candidate",
      consentAcceptedAt: now,
    });
    return sanitizeMongoUser(created);
  }

  const users = readDevUsers();
  if (users.some((u) => u.email === normalizedEmail)) {
    throw new Error("EMAIL_TAKEN");
  }
  const newUser: StoredDevUser = {
    id: crypto.randomUUID(),
    fullName: input.fullName.trim(),
    email: normalizedEmail,
    displayName: input.displayName.trim(),
    role: "candidate",
    phone: "",
    field: null,
    subjectCombination: [],
    targetScore: null,
    leaderboardOptOut: false,
    bookmarkedQuestionIds: [],
    createdAt: now.toISOString(),
    passwordHash,
    consentAcceptedAt: now.toISOString(),
    passwordResetTokenHash: null,
    passwordResetExpiresAt: null,
  };
  users.push(newUser);
  writeDevUsers(users);
  return sanitizeDevUser(newUser);
}

export async function authenticateUser(
  email: string,
  password: string
): Promise<PublicUser | null> {
  ensureDevFallbackAllowed();
  const normalizedEmail = email.trim().toLowerCase();

  if (isDbConfigured()) {
    await connectDB();
    const user = await User.findOne({ email: normalizedEmail }).select(
      "+passwordHash"
    );
    if (!user || !verifyPassword(password, user.passwordHash)) {
      return null;
    }
    return sanitizeMongoUser(user);
  }

  const users = readDevUsers();
  const user = users.find((u) => u.email === normalizedEmail);
  if (!user || !verifyPassword(password, user.passwordHash)) {
    return null;
  }
  return sanitizeDevUser(user);
}

export async function findUserById(userId: string): Promise<PublicUser | null> {
  ensureDevFallbackAllowed();

  if (isDbConfigured()) {
    await connectDB();
    const user = await User.findById(userId).lean();
    return user ? sanitizeMongoUser(user) : null;
  }

  const users = readDevUsers();
  const user = users.find((u) => u.id === userId);
  return user ? sanitizeDevUser(user) : null;
}

export async function updateUserProfile(
  userId: string,
  updates: {
    displayName?: string;
    phone?: string;
    field?: StudyField | null;
    subjectCombination?: string[];
    targetScore?: number | null;
    leaderboardOptOut?: boolean;
  }
): Promise<PublicUser | null> {
  ensureDevFallbackAllowed();

  if (isDbConfigured()) {
    await connectDB();
    const user = await User.findByIdAndUpdate(
      userId,
      { $set: updates },
      { returnDocument: "after", runValidators: true }
    ).lean();
    return user ? sanitizeMongoUser(user) : null;
  }

  const users = readDevUsers();
  const idx = users.findIndex((u) => u.id === userId);
  if (idx < 0) return null;
  users[idx] = {
    ...users[idx],
    ...updates,
  };
  writeDevUsers(users);
  return sanitizeDevUser(users[idx]);
}

export async function toggleUserBookmark(
  userId: string,
  questionKey: string
): Promise<string[] | null> {
  ensureDevFallbackAllowed();

  if (isDbConfigured()) {
    await connectDB();
    const user = await User.findById(userId);
    if (!user) return null;
    const set = new Set(user.bookmarkedQuestionIds ?? []);
    if (set.has(questionKey)) {
      set.delete(questionKey);
    } else {
      set.add(questionKey);
    }
    user.bookmarkedQuestionIds = [...set];
    await user.save();
    return user.bookmarkedQuestionIds;
  }

  const users = readDevUsers();
  const idx = users.findIndex((u) => u.id === userId);
  if (idx < 0) return null;
  const set = new Set(users[idx].bookmarkedQuestionIds);
  if (set.has(questionKey)) {
    set.delete(questionKey);
  } else {
    set.add(questionKey);
  }
  users[idx].bookmarkedQuestionIds = [...set];
  writeDevUsers(users);
  return users[idx].bookmarkedQuestionIds;
}

export async function createPasswordResetRequest(
  email: string
): Promise<{ token: string } | null> {
  ensureDevFallbackAllowed();
  const normalizedEmail = email.trim().toLowerCase();
  const rawToken = crypto.randomBytes(24).toString("hex");
  const tokenHash = hashResetToken(rawToken);
  const expiresAt = new Date(Date.now() + 1000 * 60 * 30); // 30 minutes

  if (isDbConfigured()) {
    await connectDB();
    const user = await User.findOneAndUpdate(
      { email: normalizedEmail },
      {
        $set: {
          passwordResetTokenHash: tokenHash,
          passwordResetExpiresAt: expiresAt,
        },
      }
    );
    return user ? { token: rawToken } : null;
  }

  const users = readDevUsers();
  const idx = users.findIndex((u) => u.email === normalizedEmail);
  if (idx < 0) return null;
  users[idx].passwordResetTokenHash = tokenHash;
  users[idx].passwordResetExpiresAt = expiresAt.toISOString();
  writeDevUsers(users);
  return { token: rawToken };
}

export async function resetPasswordWithToken(
  rawToken: string,
  newPassword: string
): Promise<boolean> {
  ensureDevFallbackAllowed();
  const tokenHash = hashResetToken(rawToken);
  const newHash = hashPassword(newPassword);

  if (isDbConfigured()) {
    await connectDB();
    const user = await User.findOne({
      passwordResetTokenHash: tokenHash,
      passwordResetExpiresAt: { $gt: new Date() },
    }).select("+passwordHash +passwordResetTokenHash +passwordResetExpiresAt");
    if (!user) return false;
    user.passwordHash = newHash;
    user.passwordResetTokenHash = null;
    user.passwordResetExpiresAt = null;
    await user.save();
    return true;
  }

  const users = readDevUsers();
  const now = Date.now();
  const idx = users.findIndex(
    (u) =>
      u.passwordResetTokenHash === tokenHash &&
      u.passwordResetExpiresAt &&
      new Date(u.passwordResetExpiresAt).getTime() > now
  );
  if (idx < 0) return false;
  users[idx].passwordHash = newHash;
  users[idx].passwordResetTokenHash = null;
  users[idx].passwordResetExpiresAt = null;
  writeDevUsers(users);
  return true;
}
