import { NextResponse } from "next/server";
import { getAdminSessionPayload } from "@/lib/admin-auth";
import {
  hasAdminPermission,
  type AdminPermission,
} from "@/lib/admin-permissions";
import {
  findAdminWithTokenVersion,
  type PublicAdmin,
} from "@/lib/admin-store";
import { getSessionPayload } from "@/lib/auth";
import { findUserWithTokenVersion, type PublicUser } from "@/lib/user-store";

/**
 * Resolves the authenticated student/candidate from `scrimm_session` cookie
 * and verifies that the token has not been revoked (`tokenVersion` match).
 */
export async function getAuthenticatedUser(): Promise<PublicUser | null> {
  const session = await getSessionPayload();
  if (!session) return null;

  const record = await findUserWithTokenVersion(session.userId);
  if (!record) return null;

  const expectedTv = record.tokenVersion ?? 0;
  const sessionTv = session.tv ?? 0;
  if (sessionTv !== expectedTv) {
    return null;
  }

  return record.user;
}

export async function requireAuth(): Promise<
  { user: PublicUser; response: null } | { user: null; response: NextResponse }
> {
  const user = await getAuthenticatedUser();
  if (!user) {
    return {
      user: null,
      response: NextResponse.json(
        { error: "Unauthorized" },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      ),
    };
  }
  return { user, response: null };
}

/**
 * Resolves the authenticated administrator strictly from the dedicated `Admin`
 * model and `scrimm_admin_session` cookie (completely separate from candidate `User`).
 */
export async function getAuthenticatedAdmin(): Promise<PublicAdmin | null> {
  const session = await getAdminSessionPayload();
  if (!session) return null;

  const record = await findAdminWithTokenVersion(session.adminId);
  if (!record) return null;

  if ((session.tv ?? 0) !== (record.tokenVersion ?? 0)) {
    return null;
  }

  return record.admin;
}

export async function requireAdmin(): Promise<
  | { user: PublicAdmin & { role: "admin" }; response: null }
  | { user: null; response: NextResponse }
> {
  const admin = await getAuthenticatedAdmin();
  if (!admin) {
    return {
      user: null,
      response: NextResponse.json(
        { error: "Unauthorized: administrator sign-in required." },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      ),
    };
  }
  return { user: { ...admin, role: "admin" }, response: null };
}

export async function requireAdminPermission(
  permission: AdminPermission
): Promise<
  | { user: PublicAdmin & { role: "admin" }; response: null }
  | { user: null; response: NextResponse }
> {
  const auth = await requireAdmin();
  if (!auth.user) return auth;

  if (!hasAdminPermission(auth.user.adminRole, permission)) {
    return {
      user: null,
      response: NextResponse.json(
        {
          error: `Forbidden: requires '${permission}' administrator permission.`,
        },
        { status: 403, headers: { "Cache-Control": "no-store" } }
      ),
    };
  }
  return { user: auth.user, response: null };
}
