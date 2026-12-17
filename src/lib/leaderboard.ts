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
      id: "5",
      name: "You (LJ)",
      initials: "LJ",
      subjects: "ENG · MAT · PHY · CHM",
      accuracy: 85,
      score: 320,
      testsCompleted: 8,
      isCurrentUser: true,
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
      id: "5",
      name: "You (LJ)",
      initials: "LJ",
      subjects: "ENG · MAT · PHY · CHM",
      accuracy: 85,
      score: 331,
      testsCompleted: 19,
      isCurrentUser: true,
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
      id: "5",
      name: "You (LJ)",
      initials: "LJ",
      subjects: "ENG · MAT · PHY · CHM",
      accuracy: 85,
      score: 334,
      testsCompleted: 28,
      isCurrentUser: true,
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

export function getRankedLeaderboard(
  timeframe: LeaderboardTimeframe = "week"
): RankedLeaderboardEntry[] {
  return [...LEADERBOARD_DATA[timeframe]]
    .sort((a, b) => b.score - a.score)
    .map((entry, idx) => ({ ...entry, rank: idx + 1 }));
}

/**
 * Returns 5 rows for the dashboard "Keep Going!" preview:
 * the top 4 students plus the account user at their real rank
 * (or top 5 if the account user is already inside the top 4).
 */
export function getTopFiveWithCurrentUser(
  timeframe: LeaderboardTimeframe = "week"
): RankedLeaderboardEntry[] {
  const ranked = getRankedLeaderboard(timeframe);
  const topFour = ranked.slice(0, 4);
  const currentUser = ranked.find((entry) => entry.isCurrentUser);

  if (!currentUser || topFour.some((entry) => entry.id === currentUser.id)) {
    return ranked.slice(0, 5);
  }

  return [...topFour, currentUser];
}
