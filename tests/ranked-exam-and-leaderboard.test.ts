import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  autosaveAttemptAnswers,
  cancelExamAttempt,
  canReviewAttempt,
  createRankedExamWithWindows,
  ExamError,
  getAttemptById,
  getAttemptStateForUser,
  getHiddenRankedQuestionHashes,
  invalidateExamAttempt,
  isQuestionLockedByRankedExam,
  listAllCompletedAttempts,
  listUserAttempts,
  startMockExamAttempt,
  startRankedExamAttempt,
  submitExamAttempt,
  updateRankedExamStatus,
  type StoredExamAttempt,
} from "@/lib/exam-store";
import { computeLeaderboard } from "@/lib/leaderboard";
import { checkPracticeAnswer, getPracticeQuestions } from "@/lib/question-bank";

const TEST_EXAM_STORE = path.join(
  os.tmpdir(),
  `scrimm-test-exams-${process.pid}-${Date.now()}.json`
);

process.env.SCRIMM_DEV_EXAM_STORE_FILE = TEST_EXAM_STORE;

function resetExamStore() {
  if (fs.existsSync(TEST_EXAM_STORE)) {
    fs.unlinkSync(TEST_EXAM_STORE);
  }
}

async function sampleMathHashes(count = 5): Promise<string[]> {
  const res = await getPracticeQuestions({ subject: "Mathematics" });
  return res.questions.slice(0, count).map((q) => q.sourceHash);
}

function makeAttempt(
  overrides: Partial<StoredExamAttempt> & { id: string; userId: string }
): StoredExamAttempt {
  return {
    mode: "ranked",
    category: "full_mock",
    field: "science",
    subjects: ["Use of English", "Mathematics", "Physics", "Chemistry"],
    rankedExamId: "exam-1",
    windowId: "win-m",
    sitting: "morning",
    isOfficial: true,
    activeSessionToken: "tok",
    questionHashes: [],
    answers: {},
    startedAt: "2026-12-17T08:00:00.000Z",
    deadlineAt: "2026-12-17T10:00:00.000Z",
    submittedAt: "2026-12-17T09:00:00.000Z",
    status: "submitted",
    score: 300,
    maxScore: 400,
    percentage: 75,
    timeTakenSeconds: 3600,
    subjectBreakdown: [],
    rankingEligible: true,
    invalidation: null,
    createdAt: "2026-12-17T08:00:00.000Z",
    ...overrides,
  };
}

describe("Phase 3: Ranked Examination Lifecycle, Attempt Handling, Security & Leaderboard (35 Scenarios)", () => {
  beforeEach(() => {
    resetExamStore();
  });

  afterAll(() => {
    resetExamStore();
  });

  describe("1. Examination Lifecycle (Scenarios 1–7)", () => {
    const baseDay = "2026-12-20";
    // Morning: 09:00 - 11:00 WAT (08:00 - 10:00 UTC), latest start 10:00 WAT (09:00 UTC)
    const morningOpens = `${baseDay}T08:00:00.000Z`;
    const morningLatest = `${baseDay}T09:00:00.000Z`;
    const morningCloses = `${baseDay}T10:00:00.000Z`;
    // Evening: 17:00 - 19:00 WAT (16:00 - 18:00 UTC), latest start 18:00 WAT (17:00 UTC)
    const eveningOpens = `${baseDay}T16:00:00.000Z`;
    const eveningLatest = `${baseDay}T17:00:00.000Z`;
    const eveningCloses = `${baseDay}T18:00:00.000Z`;

    async function createMathWeeklyExam() {
      const hashes = await sampleMathHashes(5);
      return createRankedExamWithWindows({
        adminId: "admin-1",
        title: "Mathematics — Week 1",
        category: "subject",
        subject: "Mathematics",
        subjects: ["Mathematics"],
        questionHashes: hashes,
        durationMinutes: 60,
        status: "open",
        windows: [
          {
            sitting: "morning",
            opensAt: morningOpens,
            latestStartAt: morningLatest,
            closesAt: morningCloses,
            status: "open",
          },
          {
            sitting: "evening",
            opensAt: eveningOpens,
            latestStartAt: eveningLatest,
            closesAt: eveningCloses,
            status: "open",
          },
        ],
      });
    }

    it("1–4: allows eligible start, blocks before opening & after latest start, and locks sitting", async () => {
      const { exam } = await createMathWeeklyExam();

      // Scenario 2: Cannot start before opening time
      await expect(
        startRankedExamAttempt({
          userId: "student-1",
          rankedExamId: exam.id,
          sitting: "morning",
          nowMs: new Date(`${baseDay}T07:59:00.000Z`).getTime(),
        })
      ).rejects.toMatchObject({ code: "BEFORE_OPEN_TIME" });

      // Scenario 3: Cannot start after latest permitted start time
      await expect(
        startRankedExamAttempt({
          userId: "student-1",
          rankedExamId: exam.id,
          sitting: "morning",
          nowMs: new Date(`${baseDay}T09:01:00.000Z`).getTime(),
        })
      ).rejects.toMatchObject({ code: "AFTER_LATEST_START" });

      // Scenario 1: Eligible start inside morning window
      const started = await startRankedExamAttempt({
        userId: "student-1",
        rankedExamId: exam.id,
        sitting: "morning",
        nowMs: new Date(`${baseDay}T08:30:00.000Z`).getTime(),
      });
      expect(started.attempt.status).toBe("in_progress");
      expect(started.attempt.sitting).toBe("morning");
      expect(started.attempt.isOfficial).toBe(true);
      expect(started.remainingSeconds).toBe(3600);

      // Scenario 4: Cannot switch sittings after starting
      await expect(
        startRankedExamAttempt({
          userId: "student-1",
          rankedExamId: exam.id,
          sitting: "evening",
          nowMs: new Date(`${baseDay}T16:10:00.000Z`).getTime(),
        })
      ).rejects.toMatchObject({ code: "SITTING_LOCKED" });
    });

    it("5–7: missed morning can take evening; completed morning cannot take evening or participate twice", async () => {
      const { exam } = await createMathWeeklyExam();

      // Scenario 5: student-missed-morning never started morning -> can take evening
      const eveningStart = await startRankedExamAttempt({
        userId: "student-missed-morning",
        rankedExamId: exam.id,
        sitting: "evening",
        nowMs: new Date(`${baseDay}T16:30:00.000Z`).getTime(),
      });
      expect(eveningStart.attempt.sitting).toBe("evening");
      expect(eveningStart.attempt.isOfficial).toBe(true);
      // Effective deadline is min(start + 60m, eveningCloses) = 17:30 UTC
      expect(eveningStart.attempt.deadlineAt).toBe(`${baseDay}T17:30:00.000Z`);

      // Scenario 6 & 7: student-morning completes morning -> blocked from evening & blocked from second morning attempt
      const morningStart = await startRankedExamAttempt({
        userId: "student-morning",
        rankedExamId: exam.id,
        sitting: "morning",
        nowMs: new Date(`${baseDay}T08:15:00.000Z`).getTime(),
      });
      await submitExamAttempt({
        attemptId: morningStart.attempt.id,
        userId: "student-morning",
        nowMs: new Date(`${baseDay}T08:45:00.000Z`).getTime(),
      });

      await expect(
        startRankedExamAttempt({
          userId: "student-morning",
          rankedExamId: exam.id,
          sitting: "evening",
          nowMs: new Date(`${baseDay}T16:15:00.000Z`).getTime(),
        })
      ).rejects.toMatchObject({ code: "SITTING_LOCKED" });

      await expect(
        startRankedExamAttempt({
          userId: "student-morning",
          rankedExamId: exam.id,
          sitting: "morning",
          nowMs: new Date(`${baseDay}T08:50:00.000Z`).getTime(),
        })
      ).rejects.toMatchObject({ code: "ALREADY_COMPLETED" });
    });
  });

  describe("2. Attempt Handling (Scenarios 8–15)", () => {
    it("8–13: preserves attempt on refresh, keeps server timer running offline/abandoned, auto-submits on expiry, idempotent submit, blocks second tab", async () => {
      const startMs = new Date("2026-12-20T10:00:00.000Z").getTime();
      const started = await startMockExamAttempt({
        userId: "u-attempt",
        field: "science",
        subjects: ["English", "Mathematics"],
        nowMs: startMs,
      });

      const firstHash = started.questions[0].sourceHash;
      await autosaveAttemptAnswers({
        attemptId: started.attempt.id,
        userId: "u-attempt",
        sessionToken: started.attempt.activeSessionToken,
        answers: { [firstHash]: "A" },
        nowMs: startMs + 60_000,
      });

      // Scenario 8 & 9: Refresh / reconnect after 15 minutes offline preserves answers & server timer kept ticking
      const resumed = await getAttemptStateForUser({
        attemptId: started.attempt.id,
        userId: "u-attempt",
        nowMs: startMs + 15 * 60_000,
      });
      expect(resumed.attempt.answers[firstHash]).toBe("A");
      expect(resumed.remainingSeconds).toBe(120 * 60 - 15 * 60);

      // Scenario 13: Second tab with a different session token cannot hijack or create an independent session
      await expect(
        autosaveAttemptAnswers({
          attemptId: started.attempt.id,
          userId: "u-attempt",
          sessionToken: "tab-2-different-token",
          answers: { [firstHash]: "B" },
          nowMs: startMs + 16 * 60_000,
        })
      ).rejects.toMatchObject({ code: "SESSION_CONFLICT", status: 409 });

      await expect(
        submitExamAttempt({
          attemptId: started.attempt.id,
          userId: "u-attempt",
          sessionToken: "tab-2-different-token",
          nowMs: startMs + 16 * 60_000,
        })
      ).rejects.toMatchObject({ code: "SESSION_CONFLICT", status: 409 });

      // Scenario 10 & 11: Abandoned / expired attempt auto-submits when deadline passes
      const expiredCheck = await getAttemptStateForUser({
        attemptId: started.attempt.id,
        userId: "u-attempt",
        nowMs: startMs + 121 * 60_000,
      });
      expect(expiredCheck.attempt.status).toBe("auto_submitted");
      expect(expiredCheck.remainingSeconds).toBe(0);

      // Scenario 12: Double submission is idempotent and does not duplicate results
      const sub1 = await submitExamAttempt({
        attemptId: started.attempt.id,
        userId: "u-attempt",
        nowMs: startMs + 122 * 60_000,
      });
      const sub2 = await submitExamAttempt({
        attemptId: started.attempt.id,
        userId: "u-attempt",
        nowMs: startMs + 123 * 60_000,
      });
      expect(sub1.attempt.id).toBe(started.attempt.id);
      expect(sub2.attempt.id).toBe(started.attempt.id);
      const allCompleted = await listAllCompletedAttempts();
      expect(allCompleted.filter((a) => a.id === started.attempt.id)).toHaveLength(1);
    });

    it("14–15: invalidated attempts are excluded from rankings while historical records remain preserved", async () => {
      const startMs = new Date("2026-12-20T10:00:00.000Z").getTime();
      const started = await startMockExamAttempt({
        userId: "u-suspect",
        field: "science",
        subjects: ["English", "Mathematics"],
        nowMs: startMs,
      });
      await submitExamAttempt({
        attemptId: started.attempt.id,
        userId: "u-suspect",
        nowMs: startMs + 120_000,
      });

      const { attempt: invAttempt, auditLog } = await invalidateExamAttempt({
        attemptId: started.attempt.id,
        adminId: "admin-1",
        adminRole: "admin",
        reason: "Abnormal automated answer pattern",
      });

      expect(invAttempt.status).toBe("invalidated");
      expect(invAttempt.rankingEligible).toBe(false);
      expect(auditLog.action).toBe("INVALIDATE_ATTEMPT");

      // Scenario 15: Historical record is preserved, not deleted
      const preserved = await getAttemptById(started.attempt.id);
      expect(preserved).not.toBeNull();
      expect(preserved?.invalidation?.reason).toBe("Abnormal automated answer pattern");

      // Scenario 14: Excluded from leaderboard rankings
      const board = computeLeaderboard({
        attempts: preserved ? [preserved] : [],
        usersById: new Map([
          ["u-suspect", { id: "u-suspect", displayName: "Suspect", leaderboardOptOut: false }],
        ]),
        board: "personal_best",
        category: "full_mock",
        period: "weekly",
        nowMs: startMs + 300_000,
      });
      expect(board.entries).toHaveLength(0);
    });
  });

  describe("3. Leaderboard Calculations (Scenarios 16–28)", () => {
    const nowMs = new Date("2026-12-20T20:00:00.000Z").getTime();

    it("16–22: Official vs Personal Best, excludes practice/invalidated, separates Subject (%) and Full Mock (/400), combines morning & evening weekly", () => {
      const usersById = new Map([
        ["u-1", { id: "u-1", displayName: "Morning Star", leaderboardOptOut: false }],
        ["u-2", { id: "u-2", displayName: "Evening Ace", leaderboardOptOut: false }],
        ["u-3", { id: "u-3", displayName: "Mock Retaker", leaderboardOptOut: false }],
      ]);

      const attempts: StoredExamAttempt[] = [
        // u-1 official ranked morning Full Mock: 340/400
        makeAttempt({
          id: "a1",
          userId: "u-1",
          mode: "ranked",
          category: "full_mock",
          rankedExamId: "wk-1",
          sitting: "morning",
          isOfficial: true,
          score: 340,
          maxScore: 400,
          percentage: 85,
          timeTakenSeconds: 4000,
          submittedAt: "2026-12-20T09:10:00.000Z",
        }),
        // u-2 official ranked evening Full Mock: 360/400
        makeAttempt({
          id: "a2",
          userId: "u-2",
          mode: "ranked",
          category: "full_mock",
          rankedExamId: "wk-1",
          sitting: "evening",
          isOfficial: true,
          score: 360,
          maxScore: 400,
          percentage: 90,
          timeTakenSeconds: 4200,
          submittedAt: "2026-12-20T17:10:00.000Z",
        }),
        // u-3 timed mock retake (not official ranked, eligible for Personal Best)
        makeAttempt({
          id: "a3",
          userId: "u-3",
          mode: "mock",
          category: "full_mock",
          rankedExamId: null,
          isOfficial: false,
          score: 310,
          maxScore: 400,
          percentage: 77.5,
          timeTakenSeconds: 3800,
          submittedAt: "2026-12-20T12:00:00.000Z",
        }),
        makeAttempt({
          id: "a4",
          userId: "u-3",
          mode: "mock",
          category: "full_mock",
          rankedExamId: null,
          isOfficial: false,
          score: 372,
          maxScore: 400,
          percentage: 93,
          timeTakenSeconds: 3500,
          submittedAt: "2026-12-20T14:00:00.000Z",
        }),
        // Non-eligible / practice-like attempt (rankingEligible: false) must be excluded
        makeAttempt({
          id: "a-practice",
          userId: "u-1",
          mode: "mock",
          category: "full_mock",
          isOfficial: false,
          rankingEligible: false,
          score: 400,
          maxScore: 400,
          percentage: 100,
          submittedAt: "2026-12-20T15:00:00.000Z",
        }),
        // Subject exam (Mathematics, %) — must NEVER mix with Full Mock
        makeAttempt({
          id: "a-subj",
          userId: "u-1",
          mode: "ranked",
          category: "subject",
          subjects: ["Mathematics"],
          rankedExamId: "math-wk-1",
          isOfficial: true,
          score: 92,
          maxScore: 100,
          percentage: 92,
          timeTakenSeconds: 2000,
          submittedAt: "2026-12-20T10:00:00.000Z",
        }),
      ];

      // Official Weekly Full Mock combines morning (u-1) & evening (u-2), excludes non-official mocks (u-3) and subject exams
      const officialFullMock = computeLeaderboard({
        attempts,
        usersById,
        board: "official",
        category: "full_mock",
        period: "weekly",
        rankedExamId: "wk-1",
        viewerUserId: "u-1",
        nowMs,
      });
      expect(officialFullMock.entries.map((e) => e.userId)).toEqual(["u-2", "u-1"]);
      expect(officialFullMock.entries[0].score).toBe(360);
      expect(officialFullMock.entries[0].maxScore).toBe(400);

      // Personal Best Full Mock uses highest valid timed score (u-3: 372/400, 2 attempts) and excludes rankingEligible:false
      const pbFullMock = computeLeaderboard({
        attempts,
        usersById,
        board: "personal_best",
        category: "full_mock",
        period: "weekly",
        viewerUserId: "u-3",
        nowMs,
      });
      expect(pbFullMock.entries[0].userId).toBe("u-3");
      expect(pbFullMock.entries[0].score).toBe(372);
      expect(pbFullMock.entries[0].attemptsCount).toBe(2);

      // Subject board is completely separate and displays percentage (/100)
      const subjectBoard = computeLeaderboard({
        attempts,
        usersById,
        board: "official",
        category: "subject",
        period: "weekly",
        subject: "Mathematics",
        viewerUserId: "u-1",
        nowMs,
      });
      expect(subjectBoard.entries).toHaveLength(1);
      expect(subjectBoard.entries[0].score).toBe(92);
      expect(subjectBoard.entries[0].maxScore).toBe(100);
    });

    it("23–28: All-Time 3-exam minimum, deterministic tie-breakers, opt-out exclusion, and outside-Top-50 own rank", () => {
      const usersById = new Map<
        string,
        { id: string; displayName: string; leaderboardOptOut: boolean }
      >();
      const attempts: StoredExamAttempt[] = [];

      // Create 52 users who each completed 3 distinct ranked exams
      for (let i = 1; i <= 52; i++) {
        const uid = `u-${i}`;
        usersById.set(uid, {
          id: uid,
          displayName: `Candidate ${i}`,
          leaderboardOptOut: i === 52, // u-52 opts out
        });
        for (let e = 1; e <= 3; e++) {
          attempts.push(
            makeAttempt({
              id: `at-${i}-${e}`,
              userId: uid,
              rankedExamId: `exam-${e}`,
              score: 400 - i * 4,
              maxScore: 400,
              percentage: ((400 - i * 4) / 400) * 100,
              timeTakenSeconds: 3000 + i * 10,
              submittedAt: `2026-12-1${e}T10:00:00.000Z`,
            })
          );
        }
      }

      // User with only 2 distinct exams (must NOT qualify for All-Time)
      usersById.set("u-two-only", {
        id: "u-two-only",
        displayName: "Two Exams Only",
        leaderboardOptOut: false,
      });
      attempts.push(
        makeAttempt({ id: "t1", userId: "u-two-only", rankedExamId: "exam-1", score: 400, percentage: 100 }),
        makeAttempt({ id: "t2", userId: "u-two-only", rankedExamId: "exam-2", score: 400, percentage: 100 })
      );

      const allTime = computeLeaderboard({
        attempts,
        usersById,
        board: "official",
        category: "full_mock",
        period: "all_time",
        viewerUserId: "u-51",
        nowMs,
      });

      // Top 50 shown, u-two-only excluded (<3 exams), u-52 excluded (opted out)
      expect(allTime.entries).toHaveLength(50);
      expect(allTime.totalRanked).toBe(51);
      expect(allTime.entries.some((r) => r.userId === "u-two-only")).toBe(false);
      expect(allTime.entries.some((r) => r.userId === "u-52")).toBe(false);

      // Scenario 28: u-51 is outside Top 50 but can still see their own rank (#51)
      expect(allTime.currentUserEntry?.userId).toBe("u-51");
      expect(allTime.currentUserEntry?.rank).toBe(51);

      // Scenarios 25 & 26: Tie-breaking (score -> shorter time -> earlier submission)
      const tieUsers = new Map([
        ["t-slow", { id: "t-slow", displayName: "Slow", leaderboardOptOut: false }],
        ["t-fast-late", { id: "t-fast-late", displayName: "Fast Late", leaderboardOptOut: false }],
        ["t-fast-early", { id: "t-fast-early", displayName: "Fast Early", leaderboardOptOut: false }],
      ]);
      const tieAttempts = [
        makeAttempt({
          id: "ta1",
          userId: "t-slow",
          score: 320,
          percentage: 80,
          timeTakenSeconds: 4000,
          submittedAt: "2026-12-20T08:30:00.000Z",
        }),
        makeAttempt({
          id: "ta2",
          userId: "t-fast-late",
          score: 320,
          percentage: 80,
          timeTakenSeconds: 3000,
          submittedAt: "2026-12-20T09:00:00.000Z",
        }),
        makeAttempt({
          id: "ta3",
          userId: "t-fast-early",
          score: 320,
          percentage: 80,
          timeTakenSeconds: 3000,
          submittedAt: "2026-12-20T08:50:00.000Z",
        }),
      ];
      const tieBoard = computeLeaderboard({
        attempts: tieAttempts,
        usersById: tieUsers,
        board: "official",
        category: "full_mock",
        period: "weekly",
        rankedExamId: "exam-1",
        viewerUserId: "t-slow",
        nowMs,
      });
      expect(tieBoard.entries.map((r) => r.userId)).toEqual([
        "t-fast-early",
        "t-fast-late",
        "t-slow",
      ]);
    });
  });

  describe("4. Security & Concurrency (Scenarios 29–35)", () => {
    it("29–32: server controls timer/score, hides correctOption during active exams, hides ranked questions from practice, blocks review/AI until closed", async () => {
      const hashes = await sampleMathHashes(4);
      const nowIso = "2026-12-20T08:30:00.000Z";
      const nowMs = new Date(nowIso).getTime();

      const { exam } = await createRankedExamWithWindows({
        adminId: "admin-1",
        title: "Security Check Exam",
        category: "subject",
        subject: "Mathematics",
        subjects: ["Mathematics"],
        questionHashes: hashes,
        durationMinutes: 45,
        status: "open",
        windows: [
          {
            sitting: "morning",
            opensAt: "2026-12-20T08:00:00.000Z",
            latestStartAt: "2026-12-20T09:00:00.000Z",
            closesAt: "2026-12-20T10:00:00.000Z",
            status: "open",
          },
        ],
      });

      // Hidden from practice while exam is open
      const hidden = await getHiddenRankedQuestionHashes();
      for (const h of hashes) {
        expect(hidden.has(h)).toBe(true);
      }
      const practiceCheck = await checkPracticeAnswer(hashes[0], "A", hidden);
      expect(practiceCheck).toBeNull();

      // Start ranked attempt -> correctOption MUST NOT be exposed on returned questions
      const started = await startRankedExamAttempt({
        userId: "u-sec",
        rankedExamId: exam.id,
        sitting: "morning",
        nowMs,
      });
      for (const q of started.questions) {
        expect("correctOption" in q).toBe(false);
        expect("explanation" in q).toBe(false);
      }

      // Submit attempt while exam is still open
      const { attempt: submitted, reviewAllowed: reviewOnSubmit } = await submitExamAttempt({
        attemptId: started.attempt.id,
        userId: "u-sec",
        answers: { [hashes[0]]: "A" },
        nowMs: nowMs + 600_000, // 10 minutes
      });
      // Server-recorded time taken is authoritative (600s)
      expect(submitted.timeTakenSeconds).toBe(600);
      expect(reviewOnSubmit).toBe(false);

      // Scenario 32: Review & AI explanations remain locked until ranked exam closes
      expect(await canReviewAttempt(submitted)).toBe(false);
      const lockedState = await getAttemptStateForUser({
        attemptId: submitted.id,
        userId: "u-sec",
        nowMs: nowMs + 610_000,
      });
      expect(lockedState.reviewAllowed).toBe(false);
      expect("correctOption" in lockedState.questions[0]).toBe(false);

      // Once admin closes the exam, review & explanations unlock
      await updateRankedExamStatus(exam.id, "closed");
      expect(await canReviewAttempt(submitted)).toBe(true);
      const unlockedState = await getAttemptStateForUser({
        attemptId: submitted.id,
        userId: "u-sec",
        nowMs: nowMs + 620_000,
      });
      expect(unlockedState.reviewAllowed).toBe(true);
      expect("correctOption" in unlockedState.questions[0]).toBe(true);
    });

    it("33–35: simultaneous starts & submissions do not duplicate; invalidation requires admin role and reason", async () => {
      const hashes = await sampleMathHashes(3);
      const nowMs = new Date("2026-12-20T08:15:00.000Z").getTime();

      const { exam } = await createRankedExamWithWindows({
        adminId: "admin-1",
        title: "Concurrency Exam",
        category: "subject",
        subject: "Mathematics",
        subjects: ["Mathematics"],
        questionHashes: hashes,
        durationMinutes: 30,
        status: "open",
        windows: [
          {
            sitting: "morning",
            opensAt: "2026-12-20T08:00:00.000Z",
            latestStartAt: "2026-12-20T09:00:00.000Z",
            closesAt: "2026-12-20T10:00:00.000Z",
            status: "open",
          },
        ],
      });

      // Scenario 33: Simultaneous start requests cannot create duplicate official attempts
      const startResults = await Promise.allSettled([
        startRankedExamAttempt({ userId: "u-race", rankedExamId: exam.id, sitting: "morning", nowMs }),
        startRankedExamAttempt({ userId: "u-race", rankedExamId: exam.id, sitting: "morning", nowMs }),
        startRankedExamAttempt({ userId: "u-race", rankedExamId: exam.id, sitting: "morning", nowMs }),
      ]);
      const fulfilledStarts = startResults.filter((r) => r.status === "fulfilled");
      expect(fulfilledStarts.length).toBeGreaterThanOrEqual(1);
      const attemptIds = new Set(
        fulfilledStarts.map((r) => (r as PromiseFulfilledResult<{ attempt: StoredExamAttempt }>).value.attempt.id)
      );
      expect(attemptIds.size).toBe(1);
      const [attemptId] = [...attemptIds];

      // Scenario 34: Simultaneous submissions cannot produce duplicate results
      const [s1, s2, s3] = await Promise.all([
        submitExamAttempt({ attemptId, userId: "u-race", nowMs: nowMs + 300_000 }),
        submitExamAttempt({ attemptId, userId: "u-race", nowMs: nowMs + 300_000 }),
        submitExamAttempt({ attemptId, userId: "u-race", nowMs: nowMs + 300_000 }),
      ]);
      expect(s1.attempt.id).toBe(attemptId);
      expect(s2.attempt.id).toBe(attemptId);
      expect(s3.attempt.id).toBe(attemptId);
      expect(s1.attempt.submittedAt).toBe(s2.attempt.submittedAt);

      // Scenario 35: Invalidation requires admin authorization and a mandatory reason
      await expect(
        invalidateExamAttempt({
          attemptId,
          adminId: "candidate-1",
          adminRole: "candidate",
          reason: "Trying as non-admin",
        })
      ).rejects.toBeInstanceOf(ExamError);

      await expect(
        invalidateExamAttempt({
          attemptId,
          adminId: "admin-1",
          adminRole: "admin",
          reason: "   ",
        })
      ).rejects.toMatchObject({ code: "REASON_REQUIRED" });
    });

    it("enforces ranked-cannot-cancel, mock-cancel exclusion, telemetry flags, frozen question lock, and subject-based full mock leaderboards", async () => {
      const nowMs = Date.parse("2026-12-20T08:15:00.000Z");

      // 1. Mock exam can be cancelled and does not appear in user history
      const mockStarted = await startMockExamAttempt({
        userId: "u-mock-cancel",
        field: null,
        subjects: ["English"],
        nowMs,
      });
      const cancelled = await cancelExamAttempt({
        attemptId: mockStarted.attempt.id,
        userId: "u-mock-cancel",
        sessionToken: mockStarted.attempt.activeSessionToken,
      });
      expect(cancelled.attempt.status).toBe("cancelled");
      expect(cancelled.attempt.rankingEligible).toBe(false);
      const userHistory = await listUserAttempts("u-mock-cancel");
      expect(userHistory.some((a) => a.id === mockStarted.attempt.id)).toBe(false);

      // 2. Ranked exam cannot be cancelled, locks questions while open, and flags >= 3 tab switches
      const hashes = await sampleMathHashes(4);
      const { exam } = await createRankedExamWithWindows({
        adminId: "admin-1",
        title: "Live Competition Guardrails",
        category: "subject",
        subject: "Mathematics",
        subjects: ["Mathematics"],
        questionHashes: hashes,
        durationMinutes: 30,
        status: "open",
        windows: [
          {
            sitting: "morning",
            opensAt: "2026-12-20T08:00:00.000Z",
            latestStartAt: "2026-12-20T09:00:00.000Z",
            closesAt: "2026-12-20T10:00:00.000Z",
            status: "open",
          },
        ],
      });

      const lockCheck = await isQuestionLockedByRankedExam(hashes[0]);
      expect(lockCheck.locked).toBe(true);
      expect(lockCheck.status).toBe("open");

      const rankedStarted = await startRankedExamAttempt({
        userId: "u-ranked-guard",
        rankedExamId: exam.id,
        sitting: "morning",
        nowMs,
      });

      await expect(
        cancelExamAttempt({
          attemptId: rankedStarted.attempt.id,
          userId: "u-ranked-guard",
          sessionToken: rankedStarted.attempt.activeSessionToken,
        })
      ).rejects.toMatchObject({ code: "RANKED_CANNOT_CANCEL" });

      await autosaveAttemptAnswers({
        attemptId: rankedStarted.attempt.id,
        userId: "u-ranked-guard",
        sessionToken: rankedStarted.attempt.activeSessionToken,
        answers: { [hashes[0]]: "A" },
        tabSwitchCount: 4,
        nowMs: nowMs + 60_000,
      });

      const submitted = await submitExamAttempt({
        attemptId: rankedStarted.attempt.id,
        userId: "u-ranked-guard",
        sessionToken: rankedStarted.attempt.activeSessionToken,
        tabSwitchCount: 4,
        nowMs: nowMs + 120_000,
      });
      expect(submitted.attempt.tabSwitchCount).toBe(4);
      expect(submitted.attempt.flaggedReason).toContain("Tab switches detected (4)");

      // 3. Subject-based ranking on full_mock attempts + provisional flag
      const usersById = new Map([
        ["u-a", { id: "u-a", displayName: "Ada", leaderboardOptOut: false }],
        ["u-b", { id: "u-b", displayName: "Bola", leaderboardOptOut: false }],
      ]);
      const fullMockAttempts: StoredExamAttempt[] = [
        makeAttempt({
          id: "fm-1",
          userId: "u-a",
          mode: "ranked",
          category: "full_mock",
          rankedExamId: "wk-open",
          isOfficial: true,
          subjects: ["English", "Mathematics", "Physics", "Chemistry"],
          score: 300,
          maxScore: 400,
          percentage: 75,
          subjectBreakdown: [
            { subject: "English", correct: 30, total: 40, scoreOutOf100: 75 },
            { subject: "Physics", correct: 36, total: 40, scoreOutOf100: 90 },
          ],
          submittedAt: "2026-12-20T09:10:00.000Z",
        }),
        makeAttempt({
          id: "fm-2",
          userId: "u-b",
          mode: "ranked",
          category: "full_mock",
          rankedExamId: "wk-open",
          isOfficial: true,
          subjects: ["English", "Biology", "Physics", "Chemistry"],
          score: 320,
          maxScore: 400,
          percentage: 80,
          subjectBreakdown: [
            { subject: "English", correct: 34, total: 40, scoreOutOf100: 85 },
            { subject: "Physics", correct: 28, total: 40, scoreOutOf100: 70 },
          ],
          submittedAt: "2026-12-20T09:15:00.000Z",
        }),
      ];

      const physicsBoard = computeLeaderboard({
        attempts: fullMockAttempts,
        usersById,
        board: "official",
        category: "full_mock",
        period: "weekly",
        subject: "Physics",
        rankedExamId: "wk-open",
        isProvisional: true,
        provisionalNotice: "Provisional rankings",
        nowMs,
      });

      expect(physicsBoard.isProvisional).toBe(true);
      expect(physicsBoard.subject).toBe("Physics");
      expect(physicsBoard.entries.map((e) => e.userId)).toEqual(["u-a", "u-b"]);
      expect(physicsBoard.entries[0].score).toBe(90);
      expect(physicsBoard.entries[0].maxScore).toBe(100);
    });
  });
});
