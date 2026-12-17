import { describe, expect, it } from "vitest";
import type { StoredExamAttempt } from "@/lib/exam-store";
import { computeLeaderboard } from "@/lib/leaderboard";

function makeAttempt(
  overrides: Partial<StoredExamAttempt> & { id: string; userId: string }
): StoredExamAttempt {
  return {
    mode: "ranked",
    category: "full_mock",
    field: "science",
    subjects: ["Use of English", "Mathematics", "Physics", "Chemistry"],
    rankedExamId: "exam-week-1",
    windowId: "win-morning",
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

describe("Leaderboard public vs signed-in access", () => {
  const nowMs = new Date("2026-12-17T12:00:00.000Z").getTime();

  it("returns an empty list with zero fake accounts when no valid results exist", () => {
    const res = computeLeaderboard({
      attempts: [],
      usersById: new Map(),
      board: "official",
      category: "full_mock",
      period: "weekly",
      nowMs,
    });
    expect(res.entries).toEqual([]);
    expect(res.totalRanked).toBe(0);
    expect(res.currentUserEntry).toBeNull();
  });

  it("shows only top 5 public entries for guests and hides opted-out users", () => {
    const usersById = new Map(
      Array.from({ length: 7 }, (_, i) => [
        `u-${i + 1}`,
        {
          id: `u-${i + 1}`,
          displayName: `Student ${i + 1}`,
          leaderboardOptOut: i === 6, // u-7 opted out
        },
      ])
    );

    const attempts = Array.from({ length: 7 }, (_, i) =>
      makeAttempt({
        id: `a-${i + 1}`,
        userId: `u-${i + 1}`,
        score: 380 - i * 10,
        percentage: ((380 - i * 10) / 400) * 100,
        timeTakenSeconds: 3000 + i * 60,
      })
    );

    // Guest view: top 5 only, no currentUserEntry
    const guestBoard = computeLeaderboard({
      attempts,
      usersById,
      board: "official",
      category: "full_mock",
      period: "weekly",
      viewerUserId: null,
      nowMs,
    });
    expect(guestBoard.entries).toHaveLength(5);
    expect(guestBoard.entries.map((r) => r.rank)).toEqual([1, 2, 3, 4, 5]);
    expect(guestBoard.entries.some((r) => r.isCurrentUser)).toBe(false);
    expect(guestBoard.currentUserEntry).toBeNull();
    expect(guestBoard.totalRanked).toBe(6); // u-7 excluded

    // Signed-in user at rank 6 sees their own entry
    const signedInBoard = computeLeaderboard({
      attempts,
      usersById,
      board: "official",
      category: "full_mock",
      period: "weekly",
      viewerUserId: "u-6",
      nowMs,
    });
    expect(signedInBoard.currentUserEntry?.userId).toBe("u-6");
    expect(signedInBoard.currentUserEntry?.rank).toBe(6);
    expect(signedInBoard.entries.some((r) => r.userId === "u-7")).toBe(false);

    // Opted-out user is excluded from public leaderboard
    const optedOutBoard = computeLeaderboard({
      attempts,
      usersById,
      board: "official",
      category: "full_mock",
      period: "weekly",
      viewerUserId: "u-7",
      nowMs,
    });
    expect(optedOutBoard.entries.some((r) => r.userId === "u-7")).toBe(false);
    expect(optedOutBoard.currentUserEntry).toBeNull();
  });
});
