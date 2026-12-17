import crypto from "node:crypto";
import { cookies } from "next/headers";
import type { AdminRole } from "@/lib/admin-permissions";

export const ADMIN_SESSION_COOKIE_NAME = "scrimm_admin_session";
const ADMIN_SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 hours

export interface AdminSessionPayload {
  adminId: string;
  email: string;
  adminRole: AdminRole;
  tv: number;
  exp: number;
}

function getAdminSessionSecret(): string {
  const fromEnv =
    process.env.ADMIN_SESSION_SECRET?.trim() ||
    process.env.SESSION_SECRET?.trim();
  if (fromEnv && fromEnv.length >= 16) return fromEnv;
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "ADMIN_SESSION_SECRET or SESSION_SECRET (min 16 chars) must be set in production."
    );
  }
  return "scrimm-edu-dev-only-admin-session-secret-change-in-production";
}

function sign(input: string): string {
  return crypto
    .createHmac("sha256", getAdminSessionSecret())
    .update(input)
    .digest("base64url");
}

export function createAdminSessionToken(
  payload: Omit<AdminSessionPayload, "exp">
): string {
  const fullPayload: AdminSessionPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ADMIN_SESSION_TTL_SECONDS,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), "utf8").toString(
    "base64url"
  );
  const sig = sign(encoded);
  return `${encoded}.${sig}`;
}

export function verifyAdminSessionToken(
  token: string
): AdminSessionPayload | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expected = sign(encoded);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as AdminSessionPayload;
    if (
      !parsed ||
      typeof parsed.adminId !== "string" ||
      typeof parsed.email !== "string" ||
      typeof parsed.exp !== "number"
    ) {
      return null;
    }
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return {
      ...parsed,
      tv: typeof parsed.tv === "number" ? parsed.tv : 0,
    };
  } catch {
    return null;
  }
}

export async function setAdminSessionCookie(
  payload: Omit<AdminSessionPayload, "exp">
): Promise<void> {
  const token = createAdminSessionToken(payload);
  const store = await cookies();
  store.set(ADMIN_SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: ADMIN_SESSION_TTL_SECONDS,
  });
}

export async function clearAdminSessionCookie(): Promise<void> {
  const store = await cookies();
  store.set(ADMIN_SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

export async function getAdminSessionPayload(): Promise<AdminSessionPayload | null> {
  const store = await cookies();
  const token = store.get(ADMIN_SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  return verifyAdminSessionToken(token);
}
