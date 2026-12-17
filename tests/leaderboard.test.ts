import { describe, expect, it } from "vitest";
import {
  getKeepGoingTopFive,
  getRankedLeaderboard,
} from "@/lib/leaderboard";

describe("Leaderboard public vs signed-in access", () => {
  it("shows only the public top 5 students without user name for guests", () => {
    const guestRows = getKeepGoingTopFive("week", null);
    expect(guestRows).toHaveLength(5);
    expect(guestRows.map((r) => r.rank)).toEqual([1, 2, 3, 4, 5]);
    expect(guestRows.some((r) => r.isCurrentUser)).toBe(false);
  });

  it("shows top 4 plus signed-in user's real rank when not opted out, and hides when opted out", () => {
    const authedRows = getKeepGoingTopFive("week", {
      id: "user-1",
      displayName: "Ada N.",
      leaderboardOptOut: false,
    });
    expect(authedRows).toHaveLength(5);
    expect(authedRows.slice(0, 4).map((r) => r.rank)).toEqual([1, 2, 3, 4]);
    expect(authedRows[4].isCurrentUser).toBe(true);
    expect(authedRows[4].name).toBe("Ada N.");
    expect(authedRows[4].rank).toBe(6);

    const optedOutFull = getRankedLeaderboard("week", {
      id: "user-1",
      displayName: "Ada N.",
      leaderboardOptOut: true,
    });
    expect(optedOutFull.some((r) => r.isCurrentUser)).toBe(false);
  });
});
