import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { AdminRole } from "@/lib/admin-permissions";
import {
  DUMMY_PASSWORD_HASH,
  hashPassword,
  verifyPassword,
} from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { Admin } from "@/models/Admin";

export const ADMIN_MAX_FAILED_LOGINS = 5;
export const ADMIN_LOCKOUT_MS = 15 * 60 * 1000;

export interface PublicAdmin {
  id: string;
  fullName: string;
  email: string;
  adminRole: AdminRole;
  status: "active" | "suspended";
  lastLoginAt: string | null;
  createdAt: string;
}

export type AdminAuthResult =
  | { status: "ok"; admin: PublicAdmin; tokenVersion: number }
  | { status: "locked"; retryAfterSeconds: number }
  | { status: "suspended" }
  | { status: "invalid" };

interface StoredDevAdmin extends PublicAdmin {
  passwordHash: string;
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

function getDevAdminStorePath(): string {
  const override = process.env.SCRIMM_DEV_ADMIN_STORE_FILE?.trim();
  if (override) return override;
  // Stored outside `.next/` so `next build` never wipes local dev admin accounts
  return path.resolve(
    /*turbopackIgnore: true*/ process.cwd(),
    ".scrimm-dev",
    "admins.json"
  );
}

function readDevAdmins(): StoredDevAdmin[] {
  const filePath = getDevAdminStorePath();
  if (!fs.existsSync(/*turbopackIgnore: true*/ filePath)) return [];
  try {
    const parsed = JSON.parse(
      fs.readFileSync(/*turbopackIgnore: true*/ filePath, "utf8")
    );
    return Array.isArray(parsed) ? (parsed as StoredDevAdmin[]) : [];
  } catch {
    return [];
  }
}

function writeDevAdmins(admins: StoredDevAdmin[]): void {
  const filePath = getDevAdminStorePath();
  const dir = path.dirname(filePath);
  if (!fs.existsSync(/*turbopackIgnore: true*/ dir)) {
    fs.mkdirSync(/*turbopackIgnore: true*/ dir, { recursive: true });
  }
  fs.writeFileSync(
    /*turbopackIgnore: true*/ filePath,
    JSON.stringify(admins, null, 2),
    "utf8"
  );
}

function sanitizeDevAdmin(a: StoredDevAdmin): PublicAdmin {
  return {
    id: a.id,
    fullName: a.fullName,
    email: a.email,
    adminRole: a.adminRole,
    status: a.status,
    lastLoginAt: a.lastLoginAt,
    createdAt: a.createdAt,
  };
}

function sanitizeMongoAdmin(doc: {
  _id: unknown;
  fullName: string;
  email: string;
  adminRole: string;
  status?: string;
  lastLoginAt?: Date | null;
  createdAt?: Date;
}): PublicAdmin {
  return {
    id: String(doc._id),
    fullName: doc.fullName,
    email: doc.email,
    adminRole: (doc.adminRole as AdminRole) || "super_admin",
    status: doc.status === "suspended" ? "suspended" : "active",
    lastLoginAt: doc.lastLoginAt ? new Date(doc.lastLoginAt).toISOString() : null,
    createdAt: doc.createdAt
      ? new Date(doc.createdAt).toISOString()
      : new Date().toISOString(),
  };
}

export async function createOrUpdateAdminAccount(input: {
  fullName: string;
  email: string;
  password: string;
  adminRole?: AdminRole;
}): Promise<{ admin: PublicAdmin; updated: boolean }> {
  ensureDevFallbackAllowed();
  const normalizedEmail = input.email.trim().toLowerCase();
  const passwordHash = hashPassword(input.password);
  const adminRole: AdminRole = input.adminRole ?? "super_admin";
  const now = new Date();

  if (isDbConfigured()) {
    await connectDB();
    const existing = await Admin.findOne({ email: normalizedEmail });
    if (existing) {
      existing.fullName = input.fullName.trim() || existing.fullName;
      existing.passwordHash = passwordHash;
      existing.adminRole = adminRole;
      existing.status = "active";
      existing.failedLoginAttempts = 0;
      existing.lockoutUntil = null;
      await existing.save();
      return { admin: sanitizeMongoAdmin(existing), updated: true };
    }
    const created = await Admin.create({
      fullName: input.fullName.trim(),
      email: normalizedEmail,
      passwordHash,
      adminRole,
      status: "active",
      failedLoginAttempts: 0,
      lockoutUntil: null,
      tokenVersion: 0,
    });
    return { admin: sanitizeMongoAdmin(created), updated: false };
  }

  const admins = readDevAdmins();
  const idx = admins.findIndex((a) => a.email === normalizedEmail);
  if (idx >= 0) {
    admins[idx] = {
      ...admins[idx],
      fullName: input.fullName.trim() || admins[idx].fullName,
      passwordHash,
      adminRole,
      status: "active",
      failedLoginAttempts: 0,
      lockoutUntil: null,
    };
    writeDevAdmins(admins);
    return { admin: sanitizeDevAdmin(admins[idx]), updated: true };
  }

  const created: StoredDevAdmin = {
    id: crypto.randomUUID(),
    fullName: input.fullName.trim(),
    email: normalizedEmail,
    adminRole,
    status: "active",
    lastLoginAt: null,
    createdAt: now.toISOString(),
    passwordHash,
    failedLoginAttempts: 0,
    lockoutUntil: null,
    tokenVersion: 0,
  };
  admins.push(created);
  writeDevAdmins(admins);
  return { admin: sanitizeDevAdmin(created), updated: false };
}

export async function authenticateAdminWithLockout(
  email: string,
  password: string
): Promise<AdminAuthResult> {
  ensureDevFallbackAllowed();
  const normalizedEmail = email.trim().toLowerCase();
  const now = Date.now();

  if (isDbConfigured()) {
    await connectDB();
    const doc = await Admin.findOne({ email: normalizedEmail }).select(
      "+passwordHash +failedLoginAttempts +lockoutUntil"
    );
    if (!doc) {
      verifyPassword(password, DUMMY_PASSWORD_HASH);
      return { status: "invalid" };
    }
    if (doc.status === "suspended") {
      verifyPassword(password, DUMMY_PASSWORD_HASH);
      return { status: "suspended" };
    }
    if (doc.lockoutUntil && doc.lockoutUntil.getTime() > now) {
      return {
        status: "locked",
        retryAfterSeconds: Math.max(
          1,
          Math.ceil((doc.lockoutUntil.getTime() - now) / 1000)
        ),
      };
    }

    const ok = verifyPassword(password, doc.passwordHash);
    if (!ok) {
      const nextFails = (doc.failedLoginAttempts ?? 0) + 1;
      doc.failedLoginAttempts = nextFails;
      if (nextFails >= ADMIN_MAX_FAILED_LOGINS) {
        doc.lockoutUntil = new Date(now + ADMIN_LOCKOUT_MS);
        doc.failedLoginAttempts = 0;
        await doc.save();
        return {
          status: "locked",
          retryAfterSeconds: Math.ceil(ADMIN_LOCKOUT_MS / 1000),
        };
      }
      await doc.save();
      return { status: "invalid" };
    }

    doc.failedLoginAttempts = 0;
    doc.lockoutUntil = null;
    doc.lastLoginAt = new Date(now);
    await doc.save();

    return {
      status: "ok",
      admin: sanitizeMongoAdmin(doc),
      tokenVersion: doc.tokenVersion ?? 0,
    };
  }

  const admins = readDevAdmins();
  const idx = admins.findIndex((a) => a.email === normalizedEmail);
  if (idx < 0) {
    verifyPassword(password, DUMMY_PASSWORD_HASH);
    return { status: "invalid" };
  }
  const record = admins[idx];
  if (record.status === "suspended") {
    verifyPassword(password, DUMMY_PASSWORD_HASH);
    return { status: "suspended" };
  }
  if (record.lockoutUntil && new Date(record.lockoutUntil).getTime() > now) {
    return {
      status: "locked",
      retryAfterSeconds: Math.max(
        1,
        Math.ceil((new Date(record.lockoutUntil).getTime() - now) / 1000)
      ),
    };
  }

  const ok = verifyPassword(password, record.passwordHash);
  if (!ok) {
    const nextFails = (record.failedLoginAttempts ?? 0) + 1;
    if (nextFails >= ADMIN_MAX_FAILED_LOGINS) {
      record.lockoutUntil = new Date(now + ADMIN_LOCKOUT_MS).toISOString();
      record.failedLoginAttempts = 0;
      writeDevAdmins(admins);
      return {
        status: "locked",
        retryAfterSeconds: Math.ceil(ADMIN_LOCKOUT_MS / 1000),
      };
    }
    record.failedLoginAttempts = nextFails;
    writeDevAdmins(admins);
    return { status: "invalid" };
  }

  record.failedLoginAttempts = 0;
  record.lockoutUntil = null;
  record.lastLoginAt = new Date(now).toISOString();
  writeDevAdmins(admins);

  return {
    status: "ok",
    admin: sanitizeDevAdmin(record),
    tokenVersion: record.tokenVersion ?? 0,
  };
}

export async function findAdminWithTokenVersion(
  adminId: string
): Promise<{ admin: PublicAdmin; tokenVersion: number } | null> {
  ensureDevFallbackAllowed();
  if (isDbConfigured()) {
    await connectDB();
    const doc = await Admin.findById(adminId).lean();
    if (!doc || doc.status === "suspended") return null;
    return {
      admin: sanitizeMongoAdmin(doc),
      tokenVersion: doc.tokenVersion ?? 0,
    };
  }

  const admins = readDevAdmins();
  const found = admins.find((a) => a.id === adminId);
  if (!found || found.status === "suspended") return null;
  return {
    admin: sanitizeDevAdmin(found),
    tokenVersion: found.tokenVersion ?? 0,
  };
}

export async function listAdminsForAdmin(): Promise<PublicAdmin[]> {
  ensureDevFallbackAllowed();
  if (isDbConfigured()) {
    await connectDB();
    const docs = await Admin.find({}).sort({ createdAt: -1 }).lean();
    return docs.map((d) => sanitizeMongoAdmin(d));
  }
  return readDevAdmins()
    .map(sanitizeDevAdmin)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function updateAdminAccountRole(input: {
  adminId: string;
  adminRole: AdminRole;
}): Promise<PublicAdmin | null> {
  ensureDevFallbackAllowed();
  if (isDbConfigured()) {
    await connectDB();
    const doc = await Admin.findByIdAndUpdate(
      input.adminId,
      { $set: { adminRole: input.adminRole } },
      { returnDocument: "after" }
    ).lean();
    return doc ? sanitizeMongoAdmin(doc) : null;
  }

  const admins = readDevAdmins();
  const idx = admins.findIndex((a) => a.id === input.adminId);
  if (idx < 0) return null;
  admins[idx].adminRole = input.adminRole;
  writeDevAdmins(admins);
  return sanitizeDevAdmin(admins[idx]);
}
