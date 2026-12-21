import { readLocalImportedQuestions } from "@/lib/csv-importer";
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

export interface ServerGradedQuestion extends ClientQuestion {
  correctOption: OptionKey;
  explanation: string;
}

function isDbConfigured(): boolean {
  return Boolean(process.env.MONGODB_URI && process.env.MONGODB_URI.trim());
}

/**
 * Loads active questions (never including correctOption) from MongoDB Atlas
 * when configured, or from local /data in non-production dev preview.
 * Optionally excludes question hashes reserved by scheduled/open ranked exams.
 */
export async function getPracticeQuestions(filters?: {
  subject?: string;
  year?: number | "all";
  topic?: string;
  excludeHashes?: Set<string>;
}): Promise<{
  questions: ClientQuestion[];
  years: number[];
  subjects: string[];
}> {
  const excluded = filters?.excludeHashes;

  if (isDbConfigured()) {
    await connectDB();
    const query: Record<string, unknown> = { isActive: true };
    if (filters?.subject && filters.subject !== "all") {
      query.subject = filters.subject;
    }
    if (filters?.year && filters.year !== "all") {
      query.year = filters.year;
    }
    if (filters?.topic && filters.topic !== "all") {
      query.topic = filters.topic;
    }
    if (excluded && excluded.size > 0) {
      query.sourceHash = { $nin: [...excluded] };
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

  const csvImported = readLocalImportedQuestions();
  const csvHashes = new Set(csvImported.map((q) => q.sourceHash));

  const combined = [
    ...csvImported.map((q) => ({
      sourceHash: q.sourceHash,
      sourceId: q.sourceId,
      subject: q.subject,
      year: q.year,
      topic: q.topic,
      questionType: q.questionType,
      passageTitle: q.passageTitle || undefined,
      passageBody: q.passageBody || undefined,
      instruction: q.instruction,
      prompt: q.prompt,
      imageUrl: q.imageUrl,
      options: q.options,
    })),
    ...report.validQuestions
      .filter((q) => !csvHashes.has(q.sourceHash))
      .map((q) => {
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
  ];

  const allSubjects = [...new Set([...subjects, ...combined.map((q) => q.subject)])].sort();

  const visible = combined.filter((q) =>
    excluded && excluded.size > 0 ? !excluded.has(q.sourceHash) : true
  );

  const matchingSubject = visible.filter((q) =>
    filters?.subject && filters.subject !== "all"
      ? q.subject === filters.subject
      : true
  );

  const years = [...new Set(matchingSubject.map((q) => q.year))].sort(
    (a, b) => b - a
  );

  const filtered = matchingSubject.filter((q) => {
    if (filters?.year && filters.year !== "all" && q.year !== filters.year) {
      return false;
    }
    if (
      filters?.topic &&
      filters.topic !== "all" &&
      (q.topic ?? "").trim().toLowerCase() !==
        filters.topic.trim().toLowerCase()
    ) {
      return false;
    }
    return true;
  });

  return {
    questions: filtered,
    years,
    subjects: allSubjects,
  };
}

/**
 * Loads ordered questions by `sourceHash` for server grading or active exam rendering.
 * Never expose `ServerGradedQuestion` to the browser during an active exam.
 */
export async function getQuestionsByHashes(
  hashes: string[],
  includeAnswers = false
): Promise<Array<ClientQuestion | ServerGradedQuestion>> {
  if (hashes.length === 0) return [];

  if (isDbConfigured()) {
    await connectDB();
    const query = Question.find({ sourceHash: { $in: hashes } });
    if (includeAnswers) {
      query.select("+correctOption +explanation");
    }
    const docs = await query.lean();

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

    const byHash = new Map<string, ClientQuestion | ServerGradedQuestion>();
    for (const d of docs) {
      const passage = d.passageId ? passageMap.get(String(d.passageId)) : null;
      const base: ClientQuestion = {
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
      if (includeAnswers && d.correctOption) {
        byHash.set(d.sourceHash, {
          ...base,
          correctOption: d.correctOption,
          explanation: d.explanation ?? "",
        });
      } else {
        byHash.set(d.sourceHash, base);
      }
    }

    return hashes
      .map((h) => byHash.get(h))
      .filter((q): q is ClientQuestion | ServerGradedQuestion => Boolean(q));
  }

  const report = inspectDataDirectory();
  const passageMap = new Map(report.passages.map((p) => [p.sourceKey, p]));
  const csvByHash = new Map(
    readLocalImportedQuestions().map((q) => [q.sourceHash, q])
  );
  const byHash = new Map(report.validQuestions.map((q) => [q.sourceHash, q]));

  const results: Array<ClientQuestion | ServerGradedQuestion> = [];
  for (const h of hashes) {
    const csvQ = csvByHash.get(h);
    if (csvQ) {
      const base: ClientQuestion = {
        sourceHash: csvQ.sourceHash,
        sourceId: csvQ.sourceId,
        subject: csvQ.subject,
        year: csvQ.year,
        topic: csvQ.topic,
        questionType: csvQ.questionType,
        passageTitle: csvQ.passageTitle || undefined,
        passageBody: csvQ.passageBody || undefined,
        instruction: csvQ.instruction,
        prompt: csvQ.prompt,
        imageUrl: csvQ.imageUrl,
        options: csvQ.options,
      };
      results.push(
        includeAnswers
          ? {
              ...base,
              correctOption: csvQ.correctOption,
              explanation: csvQ.explanation ?? "",
            }
          : base
      );
      continue;
    }

    const q = byHash.get(h);
    if (!q) continue;
    const passage = q.passageSourceKey
      ? passageMap.get(q.passageSourceKey)
      : undefined;
    const base: ClientQuestion = {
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
    if (includeAnswers) {
      results.push({
        ...base,
        correctOption: q.correctOption,
        explanation: q.explanation ?? "",
      });
    } else {
      results.push(base);
    }
  }
  return results;
}

/**
 * Checks a single practice answer on the server for instant practice feedback.
 */
export async function checkPracticeAnswer(
  sourceHash: string,
  selectedOption: OptionKey,
  hiddenHashes?: Set<string>
): Promise<{
  isCorrect: boolean;
  correctOption: OptionKey;
  explanation: string;
} | null> {
  if (hiddenHashes && hiddenHashes.has(sourceHash)) {
    return null;
  }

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

  const csvMatch = readLocalImportedQuestions().find(
    (item) => item.sourceHash === sourceHash
  );
  if (csvMatch) {
    return {
      isCorrect: csvMatch.correctOption === selectedOption,
      correctOption: csvMatch.correctOption,
      explanation: csvMatch.explanation ?? "",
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
