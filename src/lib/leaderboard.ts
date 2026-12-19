import {
  listAllCompletedAttempts,
  listRankedExamsWithWindows,
  type StoredExamAttempt,
} from "@/lib/exam-store";
import {
  formatDurationCompact,
  type LeaderboardBoard,
  type LeaderboardPeriod,
  type LeaderboardResponse,
  type LeaderboardRow,
} from "@/lib/leaderboard-shared";
import { findUsersByIds, type PublicUser } from "@/lib/user-store";
import type { ExamCategory } from "@/models/RankedExam";

export {
  formatDurationCompact,
  type LeaderboardBoard,
  type LeaderboardPeriod,
  type LeaderboardResponse,
  type LeaderboardRow,
};

export const ALL_TIME_MIN_DISTINCT_EXAMS = 3;

function makeInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "U";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export interface ComputeLeaderboardInput {
  attempts: StoredExamAttempt[];
  usersById: Map<string, Pick<PublicUser, "id" | "displayName" | "leaderboardOptOut">>;
  board: LeaderboardBoard;
  category: ExamCategory;
  period: LeaderboardPeriod;
  subject?: string | null;
  rankedExamId?: string | null;
  viewerUserId?: string | null;
  limit?: number;
  nowMs?: number;
  isProvisional?: boolean;
  provisionalNotice?: string | null;
}

/**
 * Pure, deterministic leaderboard calculator implementing:
 * - Official (first started official ranked attempt) vs Personal Best (highest eligible timed attempt)
 * - Subject (%) vs Full Mock (/400, normalized to % for All-Time) — never mixed
 * - Weekly (combined morning + evening sittings, one entry per user) vs All-Time (min 3 distinct exams)
 * - Deterministic tie-breaking: score -> shorter time -> earlier submission
 * - Privacy: excludes opted-out users from public rows, never exposes emails/phones
 */
export function computeLeaderboard(
  input: ComputeLeaderboardInput
): LeaderboardResponse {
  const nowMs = input.nowMs ?? Date.now();
  const normalizedSubject =
    input.subject && input.subject !== "all" ? input.subject : null;

  const getAttemptScoreForBoard = (
    attempt: StoredExamAttempt
  ): { score: number; maxScore: number; percentage: number } => {
    if (normalizedSubject && input.category === "full_mock") {
      const subEntry = attempt.subjectBreakdown.find(
        (s) => s.subject === normalizedSubject
      );
      if (subEntry) {
        const pct =
          subEntry.total > 0
            ? Math.round((subEntry.correct / subEntry.total) * 1000) / 10
            : subEntry.scoreOutOf100;
        return {
          score: subEntry.scoreOutOf100,
          maxScore: 100,
          percentage: pct,
        };
      }
    }
    return {
      score:
        input.category === "full_mock"
          ? attempt.score
          : Math.round(attempt.percentage),
      maxScore: input.category === "full_mock" ? attempt.maxScore : 100,
      percentage: attempt.percentage,
    };
  };

  // 1. Filter to valid completed, ranking-eligible attempts in the exact category
  const eligible = input.attempts.filter((a) => {
    if (a.status !== "submitted" && a.status !== "auto_submitted") return false;
    if (!a.rankingEligible) return false;
    if (a.category !== input.category) return false;
    if (normalizedSubject) {
      const hasInBreakdown = a.subjectBreakdown.some(
        (s) => s.subject === normalizedSubject
      );
      if (!a.subjects.includes(normalizedSubject) && !hasInBreakdown) {
        return false;
      }
    }

    const user = input.usersById.get(a.userId);
    if (!user || user.leaderboardOptOut) return false;

    if (input.board === "official") {
      if (a.mode !== "ranked" || !a.isOfficial || !a.rankedExamId) return false;
    }

    if (input.period === "weekly") {
      if (input.rankedExamId) {
        return a.rankedExamId === input.rankedExamId;
      }
      if (input.board === "official") {
        // Default weekly official board: latest ranked exam in this category or last 7 days
        const submittedMs = a.submittedAt ? new Date(a.submittedAt).getTime() : 0;
        return nowMs - submittedMs <= 7 * 24 * 60 * 60 * 1000;
      }
      const submittedMs = a.submittedAt ? new Date(a.submittedAt).getTime() : 0;
      return nowMs - submittedMs <= 7 * 24 * 60 * 60 * 1000;
    }

    // All-time requires rankedExamId for distinct exam counting on Official board
    if (input.board === "official" && !a.rankedExamId) return false;

    return true;
  });

  // 2. Aggregate per user
  interface CandidateAggregate {
    userId: string;
    displayName: string;
    initials: string;
    score: number;
    maxScore: number;
    percentage: number;
    timeTakenSeconds: number;
    attemptsCount: number;
    submittedAtMs: number;
    submittedAt: string;
  }

  const aggregates: CandidateAggregate[] = [];
  const attemptsByUser = new Map<string, StoredExamAttempt[]>();
  for (const a of eligible) {
    const list = attemptsByUser.get(a.userId) ?? [];
    list.push(a);
    attemptsByUser.set(a.userId, list);
  }

  for (const [userId, userAttempts] of attemptsByUser.entries()) {
    const user = input.usersById.get(userId);
    if (!user) continue;

    if (input.period === "weekly") {
      if (input.board === "official") {
        // One official attempt per user (earliest started if multiple ranked exams in window, or exact rankedExamId)
        const sorted = [...userAttempts].sort(
          (a, b) =>
            new Date(a.startedAt).getTime() - new Date(b.startedAt).getTime()
        );
        const pick = sorted[0];
        const subIso = pick.submittedAt ?? pick.deadlineAt;
        const metric = getAttemptScoreForBoard(pick);
        aggregates.push({
          userId,
          displayName: user.displayName,
          initials: makeInitials(user.displayName),
          score: metric.score,
          maxScore: metric.maxScore,
          percentage: metric.percentage,
          timeTakenSeconds: pick.timeTakenSeconds,
          attemptsCount: new Set(
            userAttempts.map((x) => x.rankedExamId ?? x.id)
          ).size,
          submittedAtMs: new Date(subIso).getTime(),
          submittedAt: subIso,
        });
      } else {
        // Personal Best weekly: highest score, then shortest time, then earliest submission
        const best = [...userAttempts].sort((a, b) => {
          const ma = getAttemptScoreForBoard(a);
          const mb = getAttemptScoreForBoard(b);
          if (mb.score !== ma.score) return mb.score - ma.score;
          if (a.timeTakenSeconds !== b.timeTakenSeconds) {
            return a.timeTakenSeconds - b.timeTakenSeconds;
          }
          return (
            new Date(a.submittedAt ?? a.deadlineAt).getTime() -
            new Date(b.submittedAt ?? b.deadlineAt).getTime()
          );
        })[0];
        const subIso = best.submittedAt ?? best.deadlineAt;
        const metric = getAttemptScoreForBoard(best);
        aggregates.push({
          userId,
          displayName: user.displayName,
          initials: makeInitials(user.displayName),
          score: metric.score,
          maxScore: metric.maxScore,
          percentage: metric.percentage,
          timeTakenSeconds: best.timeTakenSeconds,
          attemptsCount: userAttempts.length,
          submittedAtMs: new Date(subIso).getTime(),
          submittedAt: subIso,
        });
      }
    } else {
      // All-Time: average percentage across >= 3 distinct eligible examinations
      const byExamKey = new Map<string, StoredExamAttempt>();
      for (const a of userAttempts) {
        const examKey = a.rankedExamId ?? a.id;
        const existing = byExamKey.get(examKey);
        if (!existing) {
          byExamKey.set(examKey, a);
        } else if (input.board === "personal_best") {
          // Best eligible attempt per distinct examination
          const better =
            a.percentage > existing.percentage ||
            (a.percentage === existing.percentage &&
              a.timeTakenSeconds < existing.timeTakenSeconds);
          if (better) byExamKey.set(examKey, a);
        }
        // For Official, keep the first official attempt per distinct exam
      }

      const distinctList = [...byExamKey.values()];
      if (distinctList.length < ALL_TIME_MIN_DISTINCT_EXAMS) {
        continue;
      }

      const avgPct =
        Math.round(
          (distinctList.reduce(
            (sum, a) => sum + getAttemptScoreForBoard(a).percentage,
            0
          ) /
            distinctList.length) *
            10
        ) / 10;
      const avgTime = Math.round(
        distinctList.reduce((sum, a) => sum + a.timeTakenSeconds, 0) /
          distinctList.length
      );
      const latestSubMs = Math.max(
        ...distinctList.map((a) =>
          new Date(a.submittedAt ?? a.deadlineAt).getTime()
        )
      );

      aggregates.push({
        userId,
        displayName: user.displayName,
        initials: makeInitials(user.displayName),
        score: Math.round(avgPct),
        maxScore: 100,
        percentage: avgPct,
        timeTakenSeconds: avgTime,
        attemptsCount:
          input.board === "official"
            ? distinctList.length
            : userAttempts.length,
        submittedAtMs: latestSubMs,
        submittedAt: new Date(latestSubMs).toISOString(),
      });
    }
  }

  // 3. Deterministic tie-breaking sort
  aggregates.sort((a, b) => {
    if (input.period === "all_time") {
      if (b.percentage !== a.percentage) return b.percentage - a.percentage;
      if (a.timeTakenSeconds !== b.timeTakenSeconds) {
        return a.timeTakenSeconds - b.timeTakenSeconds;
      }
      return a.submittedAtMs - b.submittedAtMs;
    }
    if (b.score !== a.score) return b.score - a.score;
    if (b.percentage !== a.percentage) return b.percentage - a.percentage;
    if (a.timeTakenSeconds !== b.timeTakenSeconds) {
      return a.timeTakenSeconds - b.timeTakenSeconds;
    }
    return a.submittedAtMs - b.submittedAtMs;
  });

  const rankedRows: LeaderboardRow[] = aggregates.map((agg, idx) => ({
    rank: idx + 1,
    userId: agg.userId,
    displayName: agg.displayName,
    initials: agg.initials,
    score: agg.score,
    maxScore: agg.maxScore,
    percentage: agg.percentage,
    timeTakenSeconds: agg.timeTakenSeconds,
    attemptsCount: agg.attemptsCount,
    submittedAt: agg.submittedAt,
    isCurrentUser: Boolean(input.viewerUserId && agg.userId === input.viewerUserId),
  }));

  const maxLimit = input.limit ?? (input.viewerUserId ? 50 : 5);
  const topEntries = rankedRows.slice(0, maxLimit);
  const currentUserEntry = input.viewerUserId
    ? rankedRows.find((r) => r.userId === input.viewerUserId) ?? null
    : null;

  return {
    board: input.board,
    category: input.category,
    period: input.period,
    subject: normalizedSubject,
    entries: topEntries,
    totalRanked: rankedRows.length,
    currentUserEntry,
    isProvisional: Boolean(input.isProvisional),
    provisionalNotice: input.provisionalNotice ?? null,
  };
}

/**
 * Queries real completed attempts and users from persistence and computes the leaderboard.
 */
export async function queryLeaderboard(options: {
  board?: LeaderboardBoard;
  category?: ExamCategory;
  period?: LeaderboardPeriod;
  subject?: string | null;
  rankedExamId?: string | null;
  viewerUserId?: string | null;
  limit?: number;
}): Promise<LeaderboardResponse> {
  const board = options.board ?? "official";
  const category = options.category ?? "full_mock";
  const period = options.period ?? "weekly";

  const [attempts, rankedExams] = await Promise.all([
    listAllCompletedAttempts(),
    board === "official" && period === "weekly"
      ? listRankedExamsWithWindows()
      : Promise.resolve([]),
  ]);
  const userIds = attempts.map((a) => a.userId);
  const usersById = await findUsersByIds(userIds);

  let isProvisional = false;
  let provisionalNotice: string | null = null;
  if (board === "official" && period === "weekly") {
    const relevant = options.rankedExamId
      ? rankedExams.filter((r) => r.exam.id === options.rankedExamId)
      : rankedExams.filter(
          (r) =>
            r.exam.category === category &&
            (r.exam.status === "open" || r.exam.status === "closed")
        );
    if (relevant.some((r) => r.exam.status === "open" || r.exam.status === "closed")) {
      isProvisional = true;
      provisionalNotice =
        "Provisional rankings — scores are under review until the competition results are finalized.";
    }
  }

  return computeLeaderboard({
    attempts,
    usersById,
    board,
    category,
    period,
    subject: options.subject ?? null,
    rankedExamId: options.rankedExamId ?? null,
    viewerUserId: options.viewerUserId ?? null,
    limit: options.limit,
    isProvisional,
    provisionalNotice,
  });
}
