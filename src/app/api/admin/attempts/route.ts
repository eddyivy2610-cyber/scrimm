import { connection } from "next/server";
import { requireAdmin } from "@/lib/auth-guard";
import { listAllAttemptsForAdmin } from "@/lib/exam-store";
import { noStoreJson } from "@/lib/security";
import { findUsersByIds } from "@/lib/user-store";
import type { AttemptStatus } from "@/models/ExamAttempt";

export async function GET(request: Request) {
  await connection();
  const auth = await requireAdmin();
  if (auth.response) return auth.response;

  const { searchParams } = new URL(request.url);
  const statusParam = searchParams.get("status") ?? "all";
  const modeParam = searchParams.get("mode") ?? "all";
  const rankedExamId = searchParams.get("rankedExamId");

  const status: AttemptStatus | "all" =
    statusParam === "in_progress" ||
    statusParam === "submitted" ||
    statusParam === "auto_submitted" ||
    statusParam === "invalidated" ||
    statusParam === "cancelled"
      ? statusParam
      : "all";
  const mode: "mock" | "ranked" | "all" =
    modeParam === "mock" || modeParam === "ranked" ? modeParam : "all";

  const attempts = await listAllAttemptsForAdmin({
    status,
    mode,
    rankedExamId: rankedExamId || null,
    limit: 120,
  });

  const usersById = await findUsersByIds(attempts.map((a) => a.userId));

  return noStoreJson({
    attempts: attempts.map((a) => {
      const u = usersById.get(a.userId);
      return {
        ...a,
        userDisplayName: u?.displayName ?? "Unknown Candidate",
        userEmail: u?.email ?? null,
      };
    }),
  });
}
