import type { ExamCategory } from "@/models/RankedExam";

export type LeaderboardBoard = "official" | "personal_best";
export type LeaderboardPeriod = "weekly" | "all_time";

export interface LeaderboardRow {
  rank: number;
  userId: string;
  displayName: string;
  initials: string;
  score: number;
  maxScore: number;
  percentage: number;
  timeTakenSeconds: number;
  attemptsCount: number;
  submittedAt: string;
  isCurrentUser: boolean;
}

export interface LeaderboardResponse {
  board: LeaderboardBoard;
  category: ExamCategory;
  period: LeaderboardPeriod;
  subject: string | null;
  entries: LeaderboardRow[];
  totalRanked: number;
  currentUserEntry: LeaderboardRow | null;
  isProvisional?: boolean;
  provisionalNotice?: string | null;
}

/**
 * Formats seconds into compact `mm:ss` or `hh:mm` for leaderboard tables and results.
 */
export function formatDurationCompact(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (hrs > 0) {
    return `${hrs}h ${String(mins).padStart(2, "0")}m`;
  }
  return `${mins}m ${String(rem).padStart(2, "0")}s`;
}
