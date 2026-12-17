import { connection } from "next/server";
import { ADMIN_ROLES, type AdminRole } from "@/lib/admin-permissions";
import {
  listAdminsForAdmin,
  updateAdminAccountRole,
} from "@/lib/admin-store";
import { requireAdminPermission } from "@/lib/auth-guard";
import { appendAuditLog, listAllAttemptsForAdmin } from "@/lib/exam-store";
import { assertSameOrigin, noStoreJson } from "@/lib/security";
import {
  listUsersForAdmin,
  updateUserAccountStatus,
  type AccountStatus,
} from "@/lib/user-store";

export async function GET(request: Request) {
  await connection();
  const { searchParams } = new URL(request.url);
  const roleParam = searchParams.get("role") ?? "candidate";
  const permission = roleParam === "admin" ? "manage_admins" : "manage_students";

  const auth = await requireAdminPermission(permission);
  if (auth.response) return auth.response;

  if (roleParam === "admin") {
    const admins = await listAdminsForAdmin();
    return noStoreJson({
      total: admins.length,
      users: admins.map((a) => ({
        id: a.id,
        fullName: a.fullName,
        email: a.email,
        displayName: a.fullName,
        role: "admin" as const,
        adminRole: a.adminRole,
        accountStatus: a.status,
        phone: "",
        field: null,
        subjectCombination: [],
        targetScore: null,
        leaderboardOptOut: true,
        bookmarkedQuestionIds: [],
        createdAt: a.createdAt,
        examStats: { total: 0, ranked: 0, bestScore: null },
      })),
    });
  }

  const statusParam = searchParams.get("status") ?? "all";
  const search = searchParams.get("search") ?? "";
  const role =
    roleParam === "admin" || roleParam === "candidate" ? roleParam : "all";
  const status: AccountStatus | "all" =
    statusParam === "active" || statusParam === "suspended"
      ? statusParam
      : "all";

  const [{ users, total }, attempts] = await Promise.all([
    listUsersForAdmin({ role, status, search, limit: 100 }),
    listAllAttemptsForAdmin({ limit: 500 }),
  ]);

  const attemptsByUser = new Map<
    string,
    { total: number; ranked: number; bestScore: number | null }
  >();
  for (const a of attempts) {
    if (a.status !== "submitted" && a.status !== "auto_submitted") continue;
    const prev = attemptsByUser.get(a.userId) ?? {
      total: 0,
      ranked: 0,
      bestScore: null,
    };
    prev.total += 1;
    if (a.mode === "ranked") prev.ranked += 1;
    if (prev.bestScore === null || a.percentage > prev.bestScore) {
      prev.bestScore = a.percentage;
    }
    attemptsByUser.set(a.userId, prev);
  }

  return noStoreJson({
    total,
    users: users.map((u) => ({
      ...u,
      examStats: attemptsByUser.get(u.id) ?? {
        total: 0,
        ranked: 0,
        bestScore: null,
      },
    })),
  });
}

export async function PATCH(request: Request) {
  const csrfError = assertSameOrigin(request);
  if (csrfError) return csrfError;

  let body: {
    action?: "suspend" | "reactivate" | "set_admin_role";
    userId?: string;
    reason?: string;
    role?: "candidate" | "admin";
    adminRole?: AdminRole | null;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return noStoreJson({ error: "Invalid JSON payload." }, { status: 400 });
  }

  if (!body.userId) {
    return noStoreJson({ error: "userId is required." }, { status: 400 });
  }

  if (body.action === "suspend" || body.action === "reactivate") {
    const auth = await requireAdminPermission("manage_students");
    if (auth.response) return auth.response;

    const reason = (body.reason ?? "").trim();
    if (body.action === "suspend" && !reason) {
      return noStoreJson(
        { error: "A mandatory reason is required to suspend an account." },
        { status: 400 }
      );
    }

    const updated = await updateUserAccountStatus({
      userId: body.userId,
      accountStatus: body.action === "suspend" ? "suspended" : "active",
      reason,
    });
    if (!updated) {
      return noStoreJson({ error: "User not found." }, { status: 404 });
    }

    await appendAuditLog({
      adminId: auth.user.id,
      action: body.action === "suspend" ? "SUSPEND_USER" : "REACTIVATE_USER",
      targetType: "User",
      targetId: updated.id,
      reason: reason || "Reactivated student account",
      after: { accountStatus: updated.accountStatus },
    });

    return noStoreJson({ user: updated });
  }

  if (body.action === "set_admin_role") {
    const auth = await requireAdminPermission("manage_admins");
    if (auth.response) return auth.response;

    const nextAdminRole: AdminRole =
      body.adminRole && ADMIN_ROLES.includes(body.adminRole)
        ? body.adminRole
        : "analyst";

    const updated = await updateAdminAccountRole({
      adminId: body.userId,
      adminRole: nextAdminRole,
    });
    if (!updated) {
      return noStoreJson({ error: "Administrator not found." }, { status: 404 });
    }

    await appendAuditLog({
      adminId: auth.user.id,
      action: "UPDATE_ADMIN_ROLE",
      targetType: "Admin",
      targetId: updated.id,
      reason:
        body.reason?.trim() || `Set adminRole=${nextAdminRole}`,
      after: { adminRole: updated.adminRole },
    });

    return noStoreJson({ admin: updated });
  }

  return noStoreJson({ error: "Unsupported user action." }, { status: 400 });
}
