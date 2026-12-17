import { NextResponse } from "next/server";
import {
  hasAdminPermission,
  type AdminPermission,
} from "@/lib/admin-permissions";
import { getSessionPayload } from "@/lib/auth";
import { findUserWithTokenVersion, type PublicUser } from "@/lib/user-store";

/**
 * Resolves the authenticated user from the signed HTTP-only session cookie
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

export async function requireAdmin(): Promise<
  { user: PublicUser; response: null } | { user: null; response: NextResponse }
> {
  const auth = await requireAuth();
  if (!auth.user) return auth;

  if (auth.user.role !== "admin") {
    return {
      user: null,
      response: NextResponse.json(
        { error: "Forbidden: administrator access required." },
        { status: 403, headers: { "Cache-Control": "no-store" } }
      ),
    };
  }
  return { user: auth.user, response: null };
}

export async function requireAdminPermission(
  permission: AdminPermission
): Promise<
  { user: PublicUser; response: null } | { user: null; response: NextResponse }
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
