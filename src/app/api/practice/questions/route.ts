import { NextResponse } from "next/server";
import { getHiddenRankedQuestionHashes } from "@/lib/exam-store";
import { getPracticeQuestions } from "@/lib/question-bank";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const subject = searchParams.get("subject") ?? "all";
  const rawYear = searchParams.get("year");
  const topic = searchParams.get("topic") ?? "all";
  const year =
    rawYear && rawYear !== "all" && /^\d{4}$/.test(rawYear)
      ? Number(rawYear)
      : "all";

  const hiddenHashes = await getHiddenRankedQuestionHashes();
  const data = await getPracticeQuestions({
    subject,
    year,
    topic,
    excludeHashes: hiddenHashes,
  });
  return NextResponse.json(data);
}
