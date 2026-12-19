import { getAuthenticatedUser } from "@/lib/auth-guard";
import {
  queryLeaderboard,
  type LeaderboardBoard,
  type LeaderboardPeriod,
} from "@/lib/leaderboard";
import { noStoreJson } from "@/lib/security";
import type { ExamCategory } from "@/models/RankedExam";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const rawBoard = searchParams.get("board");
    const rawCategory = searchParams.get("category");
    const rawPeriod = searchParams.get("period");
    const subject = searchParams.get("subject");
    const rankedExamId = searchParams.get("rankedExamId");

    if (
      rawBoard &&
      rawBoard !== "official" &&
      rawBoard !== "personal_best"
    ) {
      return noStoreJson({ error: "Invalid board filter." }, { status: 400 });
    }
    if (
      rawCategory &&
      rawCategory !== "subject" &&
      rawCategory !== "full_mock"
    ) {
      return noStoreJson({ error: "Invalid category filter." }, { status: 400 });
    }
    if (rawPeriod && rawPeriod !== "weekly" && rawPeriod !== "all_time") {
      return noStoreJson({ error: "Invalid time period filter." }, { status: 400 });
    }

    const user = await getAuthenticatedUser();
    const board: LeaderboardBoard =
      rawBoard === "personal_best" ? "personal_best" : "official";
    const category: ExamCategory =
      rawCategory === "subject" ? "subject" : "full_mock";
    const period: LeaderboardPeriod =
      rawPeriod === "all_time" ? "all_time" : "weekly";

    const data = await queryLeaderboard({
      board,
      category,
      period,
      subject,
      rankedExamId,
      viewerUserId: user?.id ?? null,
      limit: user ? 50 : 5,
    });

    // Public leaderboards only display Official live ranked exam entries;
    // Personal Best is strictly private to the signed-in candidate.
    if (board === "personal_best") {
      return noStoreJson({
        ...data,
        entries: data.currentUserEntry ? [data.currentUserEntry] : [],
        totalRanked: data.currentUserEntry ? 1 : 0,
      });
    }

    return noStoreJson(data);
  } catch {
    return noStoreJson(
      { error: "Unable to load leaderboard data." },
      { status: 500 }
    );
  }
}
