import { NextResponse } from "next/server";
import { getPracticeQuestions } from "@/lib/question-bank";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const subject = searchParams.get("subject") ?? "all";
  const rawYear = searchParams.get("year");
  const year =
    rawYear && rawYear !== "all" && /^\d{4}$/.test(rawYear)
      ? Number(rawYear)
      : "all";

  const data = await getPracticeQuestions({ subject, year });
  return NextResponse.json(data);
}
