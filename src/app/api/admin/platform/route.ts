import { connection } from "next/server";
import {
  createAnnouncementForAdmin,
  createSubjectForAdmin,
  getPlatformSnapshot,
  listAnnouncements,
  toggleAnnouncementForAdmin,
  updatePlatformConfigForAdmin,
  updateSubjectForAdmin,
  type PlatformConfig,
  type StoredAnnouncement,
  type StoredSubject,
} from "@/lib/admin-platform";
import { resolveAiConfig } from "@/lib/ai-explain";
import { requireAdmin, requireAdminPermission } from "@/lib/auth-guard";
import { listAllAttemptsForAdmin } from "@/lib/exam-store";
import { assertSameOrigin, noStoreJson } from "@/lib/security";
import {
  drainSubmissionQueue,
  getSubmissionQueueStats,
} from "@/lib/submission-queue";
import { listUsersForAdmin } from "@/lib/user-store";

export async function GET() {
  await connection();
  const auth = await requireAdmin();
  if (auth.response) return auth.response;

  const [snapshot, announcements, studentsRes, attempts, queueStats] =
    await Promise.all([
      Promise.resolve(getPlatformSnapshot()),
      listAnnouncements({ limit: 50 }),
      listUsersForAdmin({ role: "candidate", limit: 1 }),
      listAllAttemptsForAdmin({ limit: 500 }),
      getSubmissionQueueStats(),
    ]);

  const activeSessions = attempts.filter((a) => a.status === "in_progress").length;
  const completed = attempts.filter(
    (a) => a.status === "submitted" || a.status === "auto_submitted"
  );
  const avgPercentage =
    completed.length > 0
      ? Math.round(
          completed.reduce((sum, a) => sum + a.percentage, 0) / completed.length
        )
      : 0;

  const aiConfig = resolveAiConfig();

  return noStoreJson({
    subjects: snapshot.subjects,
    announcements,
    config: snapshot.config,
    aiStatus: {
      model: aiConfig.model,
      provider: aiConfig.provider,
      configured: Boolean(aiConfig.apiKey),
    },
    queueStats,
    metrics: {
      registeredStudents: studentsRes.total,
      activeSessions,
      completedAttempts: completed.length,
      rankedAttempts: completed.filter((a) => a.mode === "ranked").length,
      mockAttempts: completed.filter((a) => a.mode === "mock").length,
      avgPercentage,
    },
  });
}

export async function POST(request: Request) {
  const csrfError = assertSameOrigin(request);
  if (csrfError) return csrfError;

  let body: {
    resource?: "subject" | "announcement" | "drain_queue";
    name?: string;
    code?: string;
    field?: StoredSubject["field"];
    isCompulsory?: boolean;
    description?: string;
    title?: string;
    body?: string;
    audience?: StoredAnnouncement["audience"];
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return noStoreJson({ error: "Invalid JSON payload." }, { status: 400 });
  }

  try {
    if (body.resource === "subject") {
      const auth = await requireAdminPermission("manage_subjects");
      if (auth.response) return auth.response;
      const subject = await createSubjectForAdmin({
        adminId: auth.user.id,
        name: String(body.name ?? ""),
        code: String(body.code ?? ""),
        field: body.field ?? "all",
        isCompulsory: Boolean(body.isCompulsory),
        description: body.description,
      });
      return noStoreJson({ subject }, { status: 201 });
    }

    if (body.resource === "announcement") {
      const auth = await requireAdminPermission("manage_announcements");
      if (auth.response) return auth.response;
      const announcement = await createAnnouncementForAdmin({
        adminId: auth.user.id,
        title: String(body.title ?? ""),
        body: String(body.body ?? ""),
        audience: body.audience ?? "all",
      });
      return noStoreJson({ announcement }, { status: 201 });
    }

    if (body.resource === "drain_queue") {
      const auth = await requireAdminPermission("monitor_attempts");
      if (auth.response) return auth.response;
      const result = await drainSubmissionQueue(100);
      const queueStats = await getSubmissionQueueStats();
      return noStoreJson({ result, queueStats });
    }

    return noStoreJson({ error: "Unsupported resource." }, { status: 400 });
  } catch (err) {
    return noStoreJson(
      { error: err instanceof Error ? err.message : "Action failed." },
      { status: 400 }
    );
  }
}

export async function PATCH(request: Request) {
  const csrfError = assertSameOrigin(request);
  if (csrfError) return csrfError;

  let body: {
    resource?: "subject" | "announcement" | "config";
    subjectId?: string;
    announcementId?: string;
    isPublished?: boolean;
    reason?: string;
    patch?: Record<string, unknown>;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return noStoreJson({ error: "Invalid JSON payload." }, { status: 400 });
  }

  if (body.resource === "subject" && body.subjectId) {
    const auth = await requireAdminPermission("manage_subjects");
    if (auth.response) return auth.response;
    const subject = await updateSubjectForAdmin({
      adminId: auth.user.id,
      subjectId: body.subjectId,
      patch: (body.patch ?? {}) as Partial<StoredSubject>,
    });
    if (!subject) {
      return noStoreJson({ error: "Subject not found." }, { status: 404 });
    }
    return noStoreJson({ subject });
  }

  if (body.resource === "announcement" && body.announcementId) {
    const auth = await requireAdminPermission("manage_announcements");
    if (auth.response) return auth.response;
    const announcement = await toggleAnnouncementForAdmin({
      adminId: auth.user.id,
      announcementId: body.announcementId,
      isPublished: Boolean(body.isPublished),
    });
    if (!announcement) {
      return noStoreJson({ error: "Announcement not found." }, { status: 404 });
    }
    return noStoreJson({ announcement });
  }

  if (body.resource === "config") {
    const auth = await requireAdminPermission("manage_settings");
    if (auth.response) return auth.response;
    const config = await updatePlatformConfigForAdmin({
      adminId: auth.user.id,
      patch: (body.patch ?? {}) as Partial<Omit<PlatformConfig, "updatedAt">>,
      reason: body.reason,
    });
    return noStoreJson({ config });
  }

  return noStoreJson({ error: "Unsupported update request." }, { status: 400 });
}
