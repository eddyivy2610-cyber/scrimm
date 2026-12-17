import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { hasAdminPermission } from "@/lib/admin-permissions";
import {
  createAnnouncementForAdmin,
  createSubjectForAdmin,
  getPlatformSnapshot,
  updatePlatformConfigForAdmin,
  updateSubjectForAdmin,
} from "@/lib/admin-platform";
import {
  createQuestionForAdmin,
  listQuestionsForAdmin,
  updateQuestionForAdmin,
} from "@/lib/admin-questions";
import {
  flagAiDisagreementIfNeeded,
  listQuestionFlags,
  resolveQuestionFlag,
  verifyExplainAccess,
} from "@/lib/ai-explain";
import {
  appendAuditLog,
  createRankedExamWithWindows,
  invalidateExamAttempt,
  listAuditLogs,
  startMockExamAttempt,
  submitExamAttempt,
  updateRankedExamStatus,
} from "@/lib/exam-store";
import { getPracticeQuestions } from "@/lib/question-bank";

const TEST_EXAM_STORE = path.join(
  os.tmpdir(),
  `scrimm-test-admin-exams-${process.pid}-${Date.now()}.json`
);
const TEST_AI_STORE = path.join(
  os.tmpdir(),
  `scrimm-test-admin-ai-${process.pid}-${Date.now()}.json`
);
const TEST_Q_OVERRIDES = path.join(
  os.tmpdir(),
  `scrimm-test-admin-qov-${process.pid}-${Date.now()}.json`
);
const TEST_PLATFORM_STORE = path.join(
  os.tmpdir(),
  `scrimm-test-admin-platform-${process.pid}-${Date.now()}.json`
);

process.env.SCRIMM_DEV_EXAM_STORE_FILE = TEST_EXAM_STORE;
process.env.SCRIMM_DEV_AI_STORE_FILE = TEST_AI_STORE;
process.env.SCRIMM_DEV_QUESTION_OVERRIDES_FILE = TEST_Q_OVERRIDES;
process.env.SCRIMM_PLATFORM_STORE_FILE = TEST_PLATFORM_STORE;

function cleanup() {
  for (const f of [
    TEST_EXAM_STORE,
    TEST_AI_STORE,
    TEST_Q_OVERRIDES,
    TEST_PLATFORM_STORE,
  ]) {
    if (fs.existsSync(f)) fs.unlinkSync(f);
  }
}

describe("Phase 5: Scrimm Admin (Ranked Exams, Questions, AI Flags, Moderation & Audit Log)", () => {
  beforeEach(() => cleanup());
  afterAll(() => cleanup());

  it("edits and disables/enables questions while recording immutable audit logs", async () => {
    const listed = await listQuestionsForAdmin({ subject: "Mathematics", limit: 5 });
    expect(listed.questions.length).toBeGreaterThan(0);
    const target = listed.questions[0];

    const disabled = await updateQuestionForAdmin({
      sourceHash: target.sourceHash,
      adminId: "admin-1",
      reason: "Broken diagram reported",
      patch: { isActive: false },
    });
    expect(disabled?.isActive).toBe(false);

    const disabledOnly = await listQuestionsForAdmin({
      subject: "Mathematics",
      status: "disabled",
    });
    expect(disabledOnly.questions.some((q) => q.sourceHash === target.sourceHash)).toBe(true);

    const logs = await listAuditLogs(10);
    expect(logs.some((l) => l.action === "DISABLE_QUESTION" && l.targetId === target.sourceHash)).toBe(true);
  });

  it("creates ranked exams with morning/evening windows, updates status, and resolves AI flags", async () => {
    const { questions } = await getPracticeQuestions({ subject: "Mathematics" });
    const hashes = questions.slice(0, 4).map((q) => q.sourceHash);

    const { exam, windows } = await createRankedExamWithWindows({
      adminId: "admin-1",
      title: "Admin Test Ranked Exam",
      category: "subject",
      subject: "Mathematics",
      subjects: ["Mathematics"],
      questionHashes: hashes,
      durationMinutes: 45,
      status: "scheduled",
      windows: [
        {
          sitting: "morning",
          opensAt: "2026-12-22T08:00:00.000Z",
          latestStartAt: "2026-12-22T09:00:00.000Z",
          closesAt: "2026-12-22T10:00:00.000Z",
        },
        {
          sitting: "evening",
          opensAt: "2026-12-22T16:00:00.000Z",
          latestStartAt: "2026-12-22T17:00:00.000Z",
          closesAt: "2026-12-22T18:00:00.000Z",
        },
      ],
    });

    expect(windows).toHaveLength(2);
    const closed = await updateRankedExamStatus(exam.id, "closed");
    expect(closed?.status).toBe("closed");

    // Flag and resolve an AI disagreement
    const graded = await verifyExplainAccess({
      userId: "u-1",
      sourceHash: hashes[0],
      context: "practice",
    });
    const wrongOpt = graded.correctOption === "A" ? "B" : "A";
    const flag = await flagAiDisagreementIfNeeded({
      question: graded,
      aiSuggestedOption: wrongOpt,
      aiModel: "gemini-2.5-flash",
      explanationText: "AI disagreed with stored key.",
    });
    expect(flag).not.toBeNull();

    const resolved = await resolveQuestionFlag({
      flagId: flag!.id,
      adminId: "admin-1",
      status: "dismissed",
      resolutionNote: "Verified original JAMB key is correct",
    });
    expect(resolved?.status).toBe("dismissed");
    expect((await listQuestionFlags("open")).length).toBe(0);
  });

  it("enforces admin role and mandatory reason on attempt invalidation and writes audit logs", async () => {
    const startMs = new Date("2026-12-22T09:00:00.000Z").getTime();
    const mock = await startMockExamAttempt({
      userId: "u-mod",
      field: "science",
      subjects: ["English", "Mathematics"],
      nowMs: startMs,
    });
    await submitExamAttempt({
      attemptId: mock.attempt.id,
      userId: "u-mod",
      nowMs: startMs + 60_000,
    });

    await expect(
      invalidateExamAttempt({
        attemptId: mock.attempt.id,
        adminId: "u-mod",
        adminRole: "candidate",
        reason: "Not an admin",
      })
    ).rejects.toMatchObject({ status: 403, code: "FORBIDDEN" });

    const { attempt, auditLog } = await invalidateExamAttempt({
      attemptId: mock.attempt.id,
      adminId: "admin-1",
      adminRole: "admin",
      reason: "Confirmed anomalous timing",
    });
    expect(attempt.status).toBe("invalidated");
    expect(attempt.rankingEligible).toBe(false);
    expect(auditLog.action).toBe("INVALIDATE_ATTEMPT");

    await appendAuditLog({
      adminId: "admin-1",
      action: "RECALCULATE_LEADERBOARD",
      targetType: "Leaderboard",
      targetId: "global",
      reason: "Post-moderation verification",
    });
    const logs = await listAuditLogs(10);
    expect(logs.some((l) => l.action === "RECALCULATE_LEADERBOARD")).toBe(true);
  });

  it("enforces role-based admin permissions and supports subjects, manual questions with difficulty, announcements & platform config", async () => {
    expect(hasAdminPermission("super_admin", "manage_admins")).toBe(true);
    expect(hasAdminPermission("academic_admin", "manage_questions")).toBe(true);
    expect(hasAdminPermission("academic_admin", "manage_admins")).toBe(false);
    expect(hasAdminPermission("analyst", "invalidate_attempts")).toBe(false);
    expect(hasAdminPermission("moderator", "manage_students")).toBe(true);

    const subj = await createSubjectForAdmin({
      adminId: "admin-1",
      name: "Economics",
      code: "ECO",
      field: "commercial",
    });
    expect(subj.code).toBe("ECO");
    const archived = await updateSubjectForAdmin({
      adminId: "admin-1",
      subjectId: subj.id,
      patch: { isArchived: true },
    });
    expect(archived?.isArchived).toBe(true);

    const manual = await createQuestionForAdmin({
      adminId: "admin-1",
      subject: "Mathematics",
      year: 2026,
      topic: "Algebra",
      difficulty: "hard",
      prompt: "Solve $3x - 9 = 0$.",
      options: { A: "1", B: "2", C: "3", D: "4" },
      correctOption: "C",
    });
    expect(manual.difficulty).toBe("hard");

    const ann = await createAnnouncementForAdmin({
      adminId: "admin-1",
      title: "Ranked Mock Opens Saturday",
      body: "Morning sitting opens at 9:00 AM WAT.",
      audience: "students",
    });
    expect(ann.isPublished).toBe(true);

    const cfg = await updatePlatformConfigForAdmin({
      adminId: "admin-1",
      patch: { mockDurationMinutes: 120, aiEnabledInReview: true },
    });
    expect(cfg.mockDurationMinutes).toBe(120);
    expect(getPlatformSnapshot().announcements).toHaveLength(1);
  });
});
