import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  DUMMY_PASSWORD_HASH,
  hashPassword,
  hashResetToken,
  verifyPassword,
  type UserRole,
} from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";

export type StudyField = "science" | "arts" | "commercial";

export const MAX_FAILED_LOGIN_ATTEMPTS = 5;
export const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minutes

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

export type AuthAttemptResult =
  | { status: "ok"; user: PublicUser; tokenVersion: number }
  | { status: "locked"; retryAfterSeconds: number }
  | { status: "invalid" };

interface StoredDevUser extends PublicUser {
  passwordHash: string;
  consentAcceptedAt: string;
  passwordResetTokenHash: string | null;
  passwordResetExpiresAt: string | null;
  failedLoginAttempts: number;
  lockoutUntil: string | null;
  tokenVersion: number;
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
  if (process.env.SCRIMM_DEV_STORE_FILE) {
    return process.env.SCRIMM_DEV_STORE_FILE;
  }
  return path.resolve(
    /*turbopackIgnore: true*/ process.cwd(),
    ".next",
    "dev-users.json"
  );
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
  fs.writeFileSync(
    /*turbopackIgnore: true*/ filePath,
    JSON.stringify(users, null, 2),
    "utf8"
  );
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
      doc.field === "science" ||
      doc.field === "arts" ||
      doc.field === "commercial"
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
    createdAt: doc.createdAt
      ? new Date(doc.createdAt).toISOString()
      : new Date().toISOString(),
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
      failedLoginAttempts: 0,
      lockoutUntil: null,
      tokenVersion: 0,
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
    failedLoginAttempts: 0,
    lockoutUntil: null,
    tokenVersion: 0,
  };
  users.push(newUser);
  writeDevUsers(users);
  return sanitizeDevUser(newUser);
}

/**
 * CLI-only helper used by `scripts/create-admin.ts` to create or promote an admin account.
 */
export async function promoteOrCreateAdminAccount(input: {
  fullName: string;
  email: string;
  password: string;
}): Promise<{ user: PublicUser; promoted: boolean }> {
  ensureDevFallbackAllowed();
  const normalizedEmail = input.email.trim().toLowerCase();
  const now = new Date();

  if (isDbConfigured()) {
    await connectDB();
    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) {
      existing.role = "admin";
      await existing.save();
      return { user: sanitizeMongoUser(existing), promoted: true };
    }
    const created = await User.create({
      fullName: input.fullName.trim(),
      email: normalizedEmail,
      passwordHash: hashPassword(input.password),
      displayName: input.fullName.trim(),
      role: "admin",
      consentAcceptedAt: now,
      leaderboardOptOut: true,
      failedLoginAttempts: 0,
      lockoutUntil: null,
      tokenVersion: 0,
    });
    return { user: sanitizeMongoUser(created), promoted: false };
  }

  const users = readDevUsers();
  const existingIdx = users.findIndex((u) => u.email === normalizedEmail);
  if (existingIdx >= 0) {
    users[existingIdx].role = "admin";
    writeDevUsers(users);
    return { user: sanitizeDevUser(users[existingIdx]), promoted: true };
  }

  const newUser: StoredDevUser = {
    id: crypto.randomUUID(),
    fullName: input.fullName.trim(),
    email: normalizedEmail,
    displayName: input.fullName.trim(),
    role: "admin",
    phone: "",
    field: null,
    subjectCombination: [],
    targetScore: null,
    leaderboardOptOut: true,
    bookmarkedQuestionIds: [],
    createdAt: now.toISOString(),
    passwordHash: hashPassword(input.password),
    consentAcceptedAt: now.toISOString(),
    passwordResetTokenHash: null,
    passwordResetExpiresAt: null,
    failedLoginAttempts: 0,
    lockoutUntil: null,
    tokenVersion: 0,
  };
  users.push(newUser);
  writeDevUsers(users);
  return { user: sanitizeDevUser(newUser), promoted: false };
}

/**
 * Authenticates a user with brute-force lockout (5 consecutive failures => 15-min lockout)
 * and constant-time dummy hashing when the email does not exist.
 */
export async function authenticateUserWithLockout(
  email: string,
  password: string
): Promise<AuthAttemptResult> {
  ensureDevFallbackAllowed();
  const normalizedEmail = email.trim().toLowerCase();
  const nowMs = Date.now();

  if (isDbConfigured()) {
    await connectDB();
    const user = await User.findOne({ email: normalizedEmail }).select(
      "+passwordHash +failedLoginAttempts +lockoutUntil"
    );

    if (!user) {
      verifyPassword(password, DUMMY_PASSWORD_HASH);
      return { status: "invalid" };
    }

    if (user.lockoutUntil && user.lockoutUntil.getTime() > nowMs) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((user.lockoutUntil.getTime() - nowMs) / 1000)
      );
      return { status: "locked", retryAfterSeconds };
    }

    const ok = verifyPassword(password, user.passwordHash);
    if (!ok) {
      const nextAttempts = (user.failedLoginAttempts ?? 0) + 1;
      user.failedLoginAttempts = nextAttempts;
      if (nextAttempts >= MAX_FAILED_LOGIN_ATTEMPTS) {
        user.lockoutUntil = new Date(nowMs + LOCKOUT_DURATION_MS);
        await user.save();
        return {
          status: "locked",
          retryAfterSeconds: Math.ceil(LOCKOUT_DURATION_MS / 1000),
        };
      }
      await user.save();
      return { status: "invalid" };
    }

    if ((user.failedLoginAttempts ?? 0) > 0 || user.lockoutUntil) {
      user.failedLoginAttempts = 0;
      user.lockoutUntil = null;
      await user.save();
    }

    return {
      status: "ok",
      user: sanitizeMongoUser(user),
      tokenVersion: user.tokenVersion ?? 0,
    };
  }

  const users = readDevUsers();
  const idx = users.findIndex((u) => u.email === normalizedEmail);
  if (idx < 0) {
    verifyPassword(password, DUMMY_PASSWORD_HASH);
    return { status: "invalid" };
  }

  const user = users[idx];
  const lockoutMs = user.lockoutUntil
    ? new Date(user.lockoutUntil).getTime()
    : 0;
  if (lockoutMs > nowMs) {
    return {
      status: "locked",
      retryAfterSeconds: Math.max(1, Math.ceil((lockoutMs - nowMs) / 1000)),
    };
  }

  const ok = verifyPassword(password, user.passwordHash);
  if (!ok) {
    const nextAttempts = (user.failedLoginAttempts ?? 0) + 1;
    users[idx].failedLoginAttempts = nextAttempts;
    if (nextAttempts >= MAX_FAILED_LOGIN_ATTEMPTS) {
      users[idx].lockoutUntil = new Date(
        nowMs + LOCKOUT_DURATION_MS
      ).toISOString();
      writeDevUsers(users);
      return {
        status: "locked",
        retryAfterSeconds: Math.ceil(LOCKOUT_DURATION_MS / 1000),
      };
    }
    writeDevUsers(users);
    return { status: "invalid" };
  }

  if ((user.failedLoginAttempts ?? 0) > 0 || user.lockoutUntil) {
    users[idx].failedLoginAttempts = 0;
    users[idx].lockoutUntil = null;
    writeDevUsers(users);
  }

  return {
    status: "ok",
    user: sanitizeDevUser(users[idx]),
    tokenVersion: users[idx].tokenVersion ?? 0,
  };
}

export async function authenticateUser(
  email: string,
  password: string
): Promise<PublicUser | null> {
  const result = await authenticateUserWithLockout(email, password);
  return result.status === "ok" ? result.user : null;
}

export async function findUserWithTokenVersion(
  userId: string
): Promise<{ user: PublicUser; tokenVersion: number } | null> {
  ensureDevFallbackAllowed();

  if (isDbConfigured()) {
    await connectDB();
    const user = await User.findById(userId).lean();
    if (!user) return null;
    return {
      user: sanitizeMongoUser(user),
      tokenVersion: user.tokenVersion ?? 0,
    };
  }

  const users = readDevUsers();
  const user = users.find((u) => u.id === userId);
  if (!user) return null;
  return {
    user: sanitizeDevUser(user),
    tokenVersion: user.tokenVersion ?? 0,
  };
}

export async function findUserById(userId: string): Promise<PublicUser | null> {
  const record = await findUserWithTokenVersion(userId);
  return record ? record.user : null;
}

export async function findUsersByIds(
  userIds: string[]
): Promise<Map<string, PublicUser>> {
  ensureDevFallbackAllowed();
  const map = new Map<string, PublicUser>();
  const uniqueIds = [...new Set(userIds.filter(Boolean))];
  if (uniqueIds.length === 0) return map;

  if (isDbConfigured()) {
    await connectDB();
    const docs = await User.find({ _id: { $in: uniqueIds } }).lean();
    for (const doc of docs) {
      const sanitized = sanitizeMongoUser(doc);
      map.set(sanitized.id, sanitized);
    }
    return map;
  }

  const users = readDevUsers();
  const idSet = new Set(uniqueIds);
  for (const u of users) {
    if (idSet.has(u.id)) {
      map.set(u.id, sanitizeDevUser(u));
    }
  }
  return map;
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
    }).select(
      "+passwordHash +passwordResetTokenHash +passwordResetExpiresAt +failedLoginAttempts +lockoutUntil"
    );
    if (!user) return false;
    user.passwordHash = newHash;
    user.passwordResetTokenHash = null;
    user.passwordResetExpiresAt = null;
    user.failedLoginAttempts = 0;
    user.lockoutUntil = null;
    // Increment tokenVersion to immediately revoke all existing sessions
    user.tokenVersion = (user.tokenVersion ?? 0) + 1;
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
  users[idx].failedLoginAttempts = 0;
  users[idx].lockoutUntil = null;
  users[idx].tokenVersion = (users[idx].tokenVersion ?? 0) + 1;
  writeDevUsers(users);
  return true;
}
