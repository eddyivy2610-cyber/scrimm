import { describe, expect, it } from "vitest";
import { getTopFiveWithCurrentUser } from "@/lib/leaderboard";

describe("Leaderboard Keep Going Top 5", () => {
  it("returns top 4 plus the account user at their real rank (#6 this week)", () => {
    const rows = getTopFiveWithCurrentUser("week");
    expect(rows).toHaveLength(5);
    expect(rows.slice(0, 4).map((r) => r.rank)).toEqual([1, 2, 3, 4]);
    expect(rows[4].isCurrentUser).toBe(true);
    expect(rows[4].rank).toBe(6);
  });
});
