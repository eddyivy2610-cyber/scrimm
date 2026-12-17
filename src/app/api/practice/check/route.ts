import { NextResponse } from "next/server";
import { checkPracticeAnswer } from "@/lib/question-bank";
import { OPTION_KEYS, type OptionKey } from "@/models/Question";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      questionKey?: string;
      selectedOption?: string;
    };

    const questionKey =
      typeof body.questionKey === "string" ? body.questionKey.trim() : "";
    const selected =
      typeof body.selectedOption === "string"
        ? body.selectedOption.trim().toUpperCase()
        : "";

    if (
      !questionKey ||
      !(OPTION_KEYS as readonly string[]).includes(selected)
    ) {
      return NextResponse.json(
        { error: "Valid questionKey and selectedOption (A-D) are required." },
        { status: 400 }
      );
    }

    const result = await checkPracticeAnswer(
      questionKey,
      selected as OptionKey
    );
    if (!result) {
      return NextResponse.json(
        { error: "Question not found." },
        { status: 404 }
      );
    }

    return NextResponse.json(result);
  } catch {
    return NextResponse.json(
      { error: "Unable to check answer." },
      { status: 500 }
    );
  }
}
