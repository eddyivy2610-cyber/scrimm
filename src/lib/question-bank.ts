import { inspectDataDirectory } from "@/lib/data-importer";
import { connectDB } from "@/lib/db";
import { Passage } from "@/models/Passage";
import { Question, type OptionKey } from "@/models/Question";

export interface ClientQuestion {
  sourceHash: string;
  sourceId?: string;
  subject: string;
  year: number;
  topic: string;
  questionType: "objective" | "comprehension" | "cloze";
  passageTitle?: string;
  passageBody?: string;
  instruction: string;
  prompt: string;
  imageUrl: string | null;
  options: Record<OptionKey, string>;
}

function isDbConfigured(): boolean {
  return Boolean(process.env.MONGODB_URI && process.env.MONGODB_URI.trim());
}

/**
 * Loads active questions (never including correctOption) from MongoDB Atlas
 * when configured, or from local /data in non-production dev preview.
 */
export async function getPracticeQuestions(filters?: {
  subject?: string;
  year?: number | "all";
}): Promise<{
  questions: ClientQuestion[];
  years: number[];
  subjects: string[];
}> {
  if (isDbConfigured()) {
    await connectDB();
    const query: Record<string, unknown> = { isActive: true };
    if (filters?.subject && filters.subject !== "all") {
      query.subject = filters.subject;
    }
    if (filters?.year && filters.year !== "all") {
      query.year = filters.year;
    }

    const [docs, allSubjects, allYears] = await Promise.all([
      Question.find(query).sort({ year: -1, sourceId: 1 }).lean(),
      Question.distinct("subject", { isActive: true }),
      Question.distinct("year", {
        isActive: true,
        ...(filters?.subject && filters.subject !== "all"
          ? { subject: filters.subject }
          : {}),
      }),
    ]);

    const passageIds = [
      ...new Set(
        docs
          .map((d) => (d.passageId ? String(d.passageId) : null))
          .filter((v): v is string => Boolean(v))
      ),
    ];
    const passages = passageIds.length
      ? await Passage.find({ _id: { $in: passageIds } }).lean()
      : [];
    const passageMap = new Map(passages.map((p) => [String(p._id), p]));

    const questions: ClientQuestion[] = docs.map((d) => {
      const passage = d.passageId ? passageMap.get(String(d.passageId)) : null;
      return {
        sourceHash: d.sourceHash,
        sourceId: d.sourceId ?? undefined,
        subject: d.subject,
        year: d.year,
        topic: d.topic,
        questionType: d.questionType,
        passageTitle: passage?.title ?? undefined,
        passageBody: passage?.body ?? undefined,
        instruction: d.instruction,
        prompt: d.prompt,
        imageUrl: d.imageUrl ?? null,
        options: d.options,
      };
    });

    return {
      questions,
      years: (allYears as number[]).sort((a, b) => b - a),
      subjects: (allSubjects as string[]).sort(),
    };
  }

  const report = inspectDataDirectory();
  const passageMap = new Map(report.passages.map((p) => [p.sourceKey, p]));
  const subjects = Object.keys(report.bySubject).sort();

  const matchingSubject = report.validQuestions.filter((q) =>
    filters?.subject && filters.subject !== "all"
      ? q.subject === filters.subject
      : true
  );

  const years = [...new Set(matchingSubject.map((q) => q.year))].sort(
    (a, b) => b - a
  );

  const filtered = matchingSubject.filter((q) =>
    filters?.year && filters.year !== "all" ? q.year === filters.year : true
  );

  return {
    questions: filtered.map((q) => {
      const passage = q.passageSourceKey
        ? passageMap.get(q.passageSourceKey)
        : undefined;
      return {
        sourceHash: q.sourceHash,
        sourceId: q.sourceId,
        subject: q.subject,
        year: q.year,
        topic: q.topic,
        questionType: q.questionType,
        passageTitle: passage?.title,
        passageBody: passage?.body,
        instruction: q.instruction,
        prompt: q.prompt,
        imageUrl: q.imageUrl,
        options: q.options,
      };
    }),
    years,
    subjects,
  };
}

/**
 * Checks a single practice answer on the server for instant practice feedback.
 */
export async function checkPracticeAnswer(
  sourceHash: string,
  selectedOption: OptionKey
): Promise<{
  isCorrect: boolean;
  correctOption: OptionKey;
  explanation: string;
} | null> {
  if (isDbConfigured()) {
    await connectDB();
    const doc = await Question.findOne({ sourceHash, isActive: true })
      .select("+correctOption +explanation")
      .lean();
    if (!doc) return null;
    return {
      isCorrect: doc.correctOption === selectedOption,
      correctOption: doc.correctOption,
      explanation: doc.explanation ?? "",
    };
  }

  const report = inspectDataDirectory();
  const q = report.validQuestions.find((item) => item.sourceHash === sourceHash);
  if (!q) return null;
  return {
    isCorrect: q.correctOption === selectedOption,
    correctOption: q.correctOption,
    explanation: q.explanation ?? "",
  };
}
