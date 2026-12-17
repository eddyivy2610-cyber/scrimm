export type LeaderboardTimeframe = "week" | "month" | "all";

export interface LeaderboardEntry {
  id: string;
  name: string;
  initials: string;
  subjects: string;
  accuracy: number;
  score: number;
  testsCompleted: number;
  isCurrentUser?: boolean;
}

export interface RankedLeaderboardEntry extends LeaderboardEntry {
  rank: number;
}

export interface LeaderboardViewer {
  id: string;
  displayName: string;
  subjects?: string[];
  targetScore?: number | null;
  leaderboardOptOut?: boolean;
}

export const LEADERBOARD_DATA: Record<LeaderboardTimeframe, LeaderboardEntry[]> = {
  week: [
    {
      id: "1",
      name: "Chidinma Okafor",
      initials: "CO",
      subjects: "ENG · MAT · PHY · CHM",
      accuracy: 94,
      score: 368,
      testsCompleted: 14,
    },
    {
      id: "2",
      name: "Ibrahim Musa",
      initials: "IM",
      subjects: "ENG · BIO · CHM · PHY",
      accuracy: 91,
      score: 354,
      testsCompleted: 12,
    },
    {
      id: "3",
      name: "Toluwani Adeyemi",
      initials: "TA",
      subjects: "ENG · MAT · PHY · CHM",
      accuracy: 89,
      score: 342,
      testsCompleted: 11,
    },
    {
      id: "4",
      name: "Amina Bello",
      initials: "AB",
      subjects: "ENG · BIO · CHM · PHY",
      accuracy: 86,
      score: 329,
      testsCompleted: 9,
    },
    {
      id: "6",
      name: "Samuel Eze",
      initials: "SE",
      subjects: "ENG · MAT · PHY · BIO",
      accuracy: 84,
      score: 324,
      testsCompleted: 8,
    },
    {
      id: "7",
      name: "Zainab Yusuf",
      initials: "ZY",
      subjects: "ENG · BIO · CHM · PHY",
      accuracy: 78,
      score: 294,
      testsCompleted: 6,
    },
  ],
  month: [
    {
      id: "2",
      name: "Ibrahim Musa",
      initials: "IM",
      subjects: "ENG · BIO · CHM · PHY",
      accuracy: 93,
      score: 372,
      testsCompleted: 29,
    },
    {
      id: "1",
      name: "Chidinma Okafor",
      initials: "CO",
      subjects: "ENG · MAT · PHY · CHM",
      accuracy: 92,
      score: 365,
      testsCompleted: 26,
    },
    {
      id: "3",
      name: "Toluwani Adeyemi",
      initials: "TA",
      subjects: "ENG · MAT · PHY · CHM",
      accuracy: 88,
      score: 348,
      testsCompleted: 23,
    },
    {
      id: "4",
      name: "Amina Bello",
      initials: "AB",
      subjects: "ENG · BIO · CHM · PHY",
      accuracy: 86,
      score: 336,
      testsCompleted: 21,
    },
    {
      id: "6",
      name: "Samuel Eze",
      initials: "SE",
      subjects: "ENG · MAT · PHY · BIO",
      accuracy: 80,
      score: 310,
      testsCompleted: 15,
    },
  ],
  all: [
    {
      id: "1",
      name: "Chidinma Okafor",
      initials: "CO",
      subjects: "ENG · MAT · PHY · CHM",
      accuracy: 95,
      score: 381,
      testsCompleted: 54,
    },
    {
      id: "2",
      name: "Ibrahim Musa",
      initials: "IM",
      subjects: "ENG · BIO · CHM · PHY",
      accuracy: 93,
      score: 374,
      testsCompleted: 49,
    },
    {
      id: "4",
      name: "Amina Bello",
      initials: "AB",
      subjects: "ENG · BIO · CHM · PHY",
      accuracy: 90,
      score: 356,
      testsCompleted: 42,
    },
    {
      id: "3",
      name: "Toluwani Adeyemi",
      initials: "TA",
      subjects: "ENG · MAT · PHY · CHM",
      accuracy: 88,
      score: 344,
      testsCompleted: 38,
    },
    {
      id: "6",
      name: "Samuel Eze",
      initials: "SE",
      subjects: "ENG · MAT · PHY · BIO",
      accuracy: 82,
      score: 318,
      testsCompleted: 24,
    },
  ],
};

function makeInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "U";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatSubjectCodes(subjects?: string[]): string {
  if (!subjects || subjects.length === 0) return "ENG · MAT · PHY · CHM";
  return subjects
    .map((s) => s.slice(0, 3).toUpperCase())
    .join(" · ");
}

export function getRankedLeaderboard(
  timeframe: LeaderboardTimeframe = "week",
  viewer?: LeaderboardViewer | null
): RankedLeaderboardEntry[] {
  const list: LeaderboardEntry[] = [...LEADERBOARD_DATA[timeframe]];

  if (viewer && !viewer.leaderboardOptOut) {
    const score =
      timeframe === "week" ? 312 : timeframe === "month" ? 326 : 334;
    list.push({
      id: viewer.id,
      name: viewer.displayName,
      initials: makeInitials(viewer.displayName),
      subjects: formatSubjectCodes(viewer.subjects),
      accuracy: 84,
      score,
      testsCompleted: timeframe === "week" ? 6 : timeframe === "month" ? 16 : 26,
      isCurrentUser: true,
    });
  }

  return list
    .sort((a, b) => b.score - a.score)
    .map((entry, idx) => ({ ...entry, rank: idx + 1 }));
}

/**
 * For guests or opted-out users: returns strictly the public top 5 students (no user name).
 * For signed-in users on the leaderboard: returns top 4 + the account user's real rank.
 */
export function getKeepGoingTopFive(
  timeframe: LeaderboardTimeframe = "week",
  viewer?: LeaderboardViewer | null
): RankedLeaderboardEntry[] {
  const ranked = getRankedLeaderboard(timeframe, viewer);

  if (!viewer || viewer.leaderboardOptOut) {
    return ranked.slice(0, 5);
  }

  const topFour = ranked.slice(0, 4);
  const currentUser = ranked.find((entry) => entry.isCurrentUser);

  if (!currentUser || topFour.some((entry) => entry.id === currentUser.id)) {
    return ranked.slice(0, 5);
  }

  return [...topFour, currentUser];
}
