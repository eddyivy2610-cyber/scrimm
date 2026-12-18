import crypto from "node:crypto";
import {
  readLocalImportedQuestions,
  writeLocalImportedQuestions,
  type CsvImportIssue,
  type ParsedCsvQuestion,
} from "@/lib/csv-importer";
import { connectDB } from "@/lib/db";
import { appendAuditLog } from "@/lib/exam-store";
import { Passage } from "@/models/Passage";
import { OPTION_KEYS, Question, type OptionKey } from "@/models/Question";

export interface RawJsonPassage {
  _id?: string;
  id?: string;
  passageId?: string;
  sourceKey?: string;
  subject?: string;
  year?: number | string;
  label?: string;
  title?: string;
  text?: string | null;
  body?: string | null;
  type?: string;
  parseStatus?: string;
}

export interface RawJsonQuestion {
  _id?: string;
  id?: string;
  subject?: string;
  year?: number | string;
  number?: number | string;
  questionNumber?: number | string;
  passageId?: string | null;
  novel?: { title?: string | null; author?: string | null } | string | null;
  instruction?: string | null;
  stem?: string | null;
  prompt?: string | null;
  targetSpan?: string | null;
  options?: Partial<Record<string, string | null>> | null;
  answer?: string | null;
  correctOption?: string | null;
  explanation?: string | null;
  note?: string | null;
  topic?: string | null;
  subtopic?: string | null;
  difficulty?: string | null;
  questionType?: string | null;
  parseStatus?: string | null;
  imageUrl?: string | null;
  verification?: { status?: string | null } | null;
}

export interface JsonImportReport {
  dryRun: boolean;
  batchHash: string;
  totalQuestions: number;
  validCount: number;
  inserted: number;
  updated: number;
  passagesCount: number;
  skipped: {
    meta: number;
    novel: number;
    failedParse: number;
    missingPassage: number;
    invalidFields: number;
  };
  byYear: Record<string, number>;
  issues: CsvImportIssue[];
}

function isDbConfigured(): boolean {
  return Boolean(process.env.MONGODB_URI && process.env.MONGODB_URI.trim());
}

function computeSourceHash(
  subject: string,
  year: number,
  prompt: string,
  options: Record<OptionKey, string>
): string {
  const canonical = [
    subject.trim().toLowerCase(),
    String(year),
    prompt.trim().toLowerCase().replace(/\s+/g, " "),
    options.A.trim().toLowerCase(),
    options.B.trim().toLowerCase(),
    options.C.trim().toLowerCase(),
    options.D.trim().toLowerCase(),
  ].join("|");
  return crypto.createHash("sha256").update(canonical).digest("hex");
}

/**
 * Parses standard JSON (object bundle or array), JSONL (one JSON object per line),
 * or concatenated JSON objects (`{...}{...}`).
 */
export function parseFlexibleJsonInput(rawText: string): {
  defaultSubject?: string;
  passages: RawJsonPassage[];
  questions: RawJsonQuestion[];
} {
  const cleaned = rawText.replace(/^\uFEFF/, "").trim();
  if (!cleaned) {
    throw new Error("JSON/JSONL input is empty.");
  }

  const classifyArray = (
    items: unknown[]
  ): { passages: RawJsonPassage[]; questions: RawJsonQuestion[] } => {
    const passages: RawJsonPassage[] = [];
    const questions: RawJsonQuestion[] = [];
    for (const item of items) {
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      const obj = item as Record<string, unknown>;
      const hasOptions = Boolean(obj.options && typeof obj.options === "object");
      const hasStem =
        typeof obj.stem === "string" || typeof obj.prompt === "string";
      const hasPassageBody =
        (typeof obj.text === "string" ||
          obj.text === null ||
          typeof obj.body === "string") &&
        !hasOptions &&
        !hasStem;

      if (hasPassageBody) {
        passages.push(obj as RawJsonPassage);
      } else {
        questions.push(obj as RawJsonQuestion);
      }
    }
    return { passages, questions };
  };

  // 1. Try standard single JSON document first
  try {
    const parsed = JSON.parse(cleaned) as unknown;
    if (Array.isArray(parsed)) {
      return classifyArray(parsed);
    }
    if (parsed && typeof parsed === "object") {
      const bundle = parsed as Record<string, unknown>;
      if (Array.isArray(bundle.questions) || Array.isArray(bundle.passages)) {
        return {
          defaultSubject:
            typeof bundle.subject === "string" ? bundle.subject.trim() : undefined,
          passages: Array.isArray(bundle.passages)
            ? (bundle.passages as RawJsonPassage[])
            : [],
          questions: Array.isArray(bundle.questions)
            ? (bundle.questions as RawJsonQuestion[])
            : [],
        };
      }
      // Single object
      return classifyArray([bundle]);
    }
  } catch {
    // Fall through to JSONL / concatenated JSON parsing
  }

  // 2. Try JSONL (newline-delimited)
  const lines = cleaned
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length > 1) {
    try {
      const parsedLines = lines.map((l) => JSON.parse(l) as unknown);
      return classifyArray(parsedLines);
    } catch {
      // Fall through to concatenated JSON objects `{...}{...}`
    }
  }

  // 3. Try concatenated top-level JSON objects (`{...}{...}` with optional whitespace)
  const objects: unknown[] = [];
  let depth = 0;
  let inString = false;
  let escaped = false;
  let start = -1;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === "{") {
      if (depth === 0) start = i;
      depth++;
    } else if (ch === "}") {
      depth--;
      if (depth === 0 && start >= 0) {
        const slice = cleaned.slice(start, i + 1);
        objects.push(JSON.parse(slice));
        start = -1;
      }
    }
  }

  if (objects.length > 0 && depth === 0) {
    return classifyArray(objects);
  }

  throw new Error(
    "Could not parse input as valid JSON, JSON array, or JSONL."
  );
}

function formatPromptWithTargetSpan(
  prompt: string,
  targetSpan: string | null | undefined,
  topic: string,
  subtopic: string
): string {
  const span = targetSpan?.trim();
  if (!span || span.length < 1) return prompt;
  if (
    prompt.includes(`*${span}*`) ||
    prompt.includes(`<u>${span}</u>`) ||
    prompt.includes(`**${span}**`)
  ) {
    return prompt;
  }
  const idx = prompt.indexOf(span);
  if (idx < 0) return prompt;

  const isOralUnderline =
    topic.toLowerCase() === "oral" ||
    /vowel|consonant/.test(subtopic.toLowerCase());
  const wrapped = isOralUnderline ? `<u>${span}</u>` : `*${span}*`;
  return `${prompt.slice(0, idx)}${wrapped}${prompt.slice(idx + span.length)}`;
}

function normalizeTopic(topic: string | null | undefined, subtopic: string | null | undefined): string {
  const t = (topic ?? "").trim().toLowerCase();
  const s = (subtopic ?? "").trim().toLowerCase();
  if (t === "comprehension" || s === "reading_comp") return "Comprehension";
  if (t === "cloze" || s === "gap_fill") return "Cloze";
  if (s === "antonyms") return "Antonyms";
  if (s === "synonyms") return "Synonyms";
  if (s === "sentence_interpretation") return "Interpretation";
  if (t === "oral" || /vowel|consonant|rhyme|stress/.test(s)) return "Oral English";
  if (t === "lexis" || t === "structure") return "Lexis & Structure";
  return (topic ?? "").trim() || "General";
}

function normalizeQuestionType(
  rawType: string | null | undefined,
  topic: string,
  hasPassage: boolean
): "objective" | "comprehension" | "cloze" {
  const t = (rawType ?? "").trim().toLowerCase();
  if (t === "cloze" || topic.toLowerCase() === "cloze") return "cloze";
  if (t === "comprehension" || hasPassage) return "comprehension";
  return "objective";
}

export function generateJsonTemplate(): string {
  return JSON.stringify(
    {
      subject: "English",
      passages: [
        {
          _id: "2018-A",
          year: 2018,
          label: "PASSAGE A",
          type: "comprehension",
          text: "Sample comprehension passage text goes here...",
          parseStatus: "ok",
        },
      ],
      questions: [
        {
          _id: "2018-3",
          year: 2018,
          number: 3,
          passageId: "2018-A",
          novel: null,
          instruction:
            "Read the following passage and answer the questions that follow.",
          stem: "\"...rock the boat\" What figure of speech is this expression?",
          targetSpan: "rock the boat",
          options: {
            A: "Simile",
            B: "Metaphor",
            C: "Personification",
            D: "Hyperbole",
          },
          answer: "B",
          topic: "comprehension",
          subtopic: "reading_comp",
          parseStatus: "ok",
        },
      ],
    },
    null,
    2
  );
}

/**
 * Validates (dryRun=true) or commits (dryRun=false) questions + passages from JSON or JSONL.
 * Automatically filters out exam-admin meta questions ("Paper Type"), failed parses,
 * missing passages, and (by default) novel set-text questions.
 */
export async function importQuestionsFromJson(input: {
  jsonText: string;
  adminId: string;
  defaultSubject?: string;
  skipNovels?: boolean;
  dryRun?: boolean;
}): Promise<JsonImportReport> {
  const dryRun = Boolean(input.dryRun);
  const skipNovels = input.skipNovels !== false;
  const batchHash = crypto
    .createHash("sha256")
    .update(input.jsonText)
    .digest("hex")
    .slice(0, 16);

  const parsed = parseFlexibleJsonInput(input.jsonText);
  const fallbackSubject =
    input.defaultSubject?.trim() || parsed.defaultSubject || "English";

  const issues: CsvImportIssue[] = [];
  const skipped = {
    meta: 0,
    novel: 0,
    failedParse: 0,
    missingPassage: 0,
    invalidFields: 0,
  };
  const byYear: Record<string, number> = {};

  // Index passages provided in the payload
  const passagesByKey = new Map<
    string,
    { subject: string; year: number; title: string; body: string }
  >();

  for (let i = 0; i < parsed.passages.length; i++) {
    const p = parsed.passages[i];
    const key = String(p._id ?? p.id ?? p.passageId ?? p.sourceKey ?? "").trim();
    const body = String(p.text ?? p.body ?? "").trim();
    const yearNum = Number(p.year);
    if (!key) {
      issues.push({
        row: i + 1,
        severity: "warning",
        message: "Skipped passage without _id / sourceKey.",
      });
      continue;
    }
    if (!body || p.parseStatus === "missing_text" || p.parseStatus === "corrupted") {
      issues.push({
        row: i + 1,
        severity: "warning",
        message: `Passage "${key}" has no usable text (${p.parseStatus ?? "empty"}).`,
      });
      continue;
    }
    passagesByKey.set(key, {
      subject: p.subject?.trim() || fallbackSubject,
      year: Number.isInteger(yearNum) && yearNum >= 1970 ? yearNum : 2020,
      title: String(p.label ?? p.title ?? key).trim(),
      body,
    });
  }

  // If DB is configured, also look up any referenced passageIds already stored in MongoDB
  const existingDbPassageMap = new Map<
    string,
    { _id: unknown; title: string; body: string }
  >();
  if (isDbConfigured()) {
    const referencedKeys = [
      ...new Set(
        parsed.questions
          .map((q) => (q.passageId ? String(q.passageId).trim() : ""))
          .filter((k) => k.length > 0 && !passagesByKey.has(k))
      ),
    ];
    if (referencedKeys.length > 0) {
      await connectDB();
      const dbPassages = await Passage.find({
        sourceKey: { $in: referencedKeys },
      })
        .select("_id sourceKey title body")
        .lean();
      for (const doc of dbPassages) {
        existingDbPassageMap.set(doc.sourceKey, {
          _id: doc._id,
          title: doc.title,
          body: doc.body,
        });
      }
    }
  }

  const validQuestions: ParsedCsvQuestion[] = [];
  const seenHashes = new Set<string>();

  for (let i = 0; i < parsed.questions.length; i++) {
    const rowNum = i + 1;
    const q = parsed.questions[i];
    const rawTopic = String(q.topic ?? "").trim().toLowerCase();
    const rawSubtopic = String(q.subtopic ?? "").trim().toLowerCase();
    const rawParseStatus = String(q.parseStatus ?? "ok").trim().toLowerCase();

    // 1. Skip exam-admin "Paper Type" meta questions
    if (rawTopic === "meta" || rawSubtopic === "paper_type") {
      skipped.meta++;
      continue;
    }

    // 2. Skip novel questions if skipNovels is enabled
    const hasNovelObj =
      (typeof q.novel === "string" && q.novel.trim().length > 0) ||
      (q.novel &&
        typeof q.novel === "object" &&
        typeof q.novel.title === "string" &&
        q.novel.title.trim().length > 0);
    if (skipNovels && (rawTopic === "novel" || hasNovelObj)) {
      skipped.novel++;
      continue;
    }

    // 3. Skip failed parses
    if (rawParseStatus === "failed") {
      skipped.failedParse++;
      issues.push({
        row: rowNum,
        severity: "warning",
        message: `Question "${q._id ?? rowNum}" skipped (parseStatus=failed).`,
      });
      continue;
    }

    const subject = q.subject?.trim() || fallbackSubject;
    const yearNum = Number(q.year);
    if (!Number.isInteger(yearNum) || yearNum < 1970 || yearNum > 2099) {
      skipped.invalidFields++;
      issues.push({
        row: rowNum,
        severity: "error",
        message: `Question "${q._id ?? rowNum}": invalid year "${q.year}".`,
      });
      continue;
    }

    const rawPrompt = String(q.stem ?? q.prompt ?? "").trim();
    if (!rawPrompt) {
      skipped.invalidFields++;
      issues.push({
        row: rowNum,
        severity: "error",
        message: `Question "${q._id ?? rowNum}": stem/prompt is empty.`,
      });
      continue;
    }

    const rawOpts = q.options ?? {};
    const options = {} as Record<OptionKey, string>;
    let missingOpt: string | null = null;
    for (const key of OPTION_KEYS) {
      const val = String(rawOpts[key] ?? rawOpts[key.toLowerCase()] ?? "").trim();
      if (!val) {
        missingOpt = key;
        break;
      }
      options[key] = val;
    }
    if (missingOpt) {
      skipped.invalidFields++;
      issues.push({
        row: rowNum,
        severity: "error",
        message: `Question "${q._id ?? rowNum}": missing option ${missingOpt}.`,
      });
      continue;
    }

    const rawAnswer = String(q.answer ?? q.correctOption ?? "")
      .trim()
      .toUpperCase();
    if (!OPTION_KEYS.includes(rawAnswer as OptionKey)) {
      skipped.invalidFields++;
      issues.push({
        row: rowNum,
        severity: "error",
        message: `Question "${q._id ?? rowNum}": answer must be A, B, C, or D (got "${rawAnswer || "null"}").`,
      });
      continue;
    }

    const passageKey = q.passageId ? String(q.passageId).trim() : null;
    let resolvedTitle = "";
    let resolvedBody = "";
    if (passageKey) {
      const inBatch = passagesByKey.get(passageKey);
      const inDb = existingDbPassageMap.get(passageKey);
      if (inBatch) {
        resolvedTitle = inBatch.title;
        resolvedBody = inBatch.body;
      } else if (inDb) {
        resolvedTitle = inDb.title;
        resolvedBody = inDb.body;
      } else {
        skipped.missingPassage++;
        issues.push({
          row: rowNum,
          severity: "error",
          message: `Question "${q._id ?? rowNum}": passageId "${passageKey}" was not found or has no text.`,
        });
        continue;
      }
    }

    const prompt = formatPromptWithTargetSpan(
      rawPrompt,
      q.targetSpan,
      rawTopic,
      rawSubtopic
    );

    const sourceHash = computeSourceHash(subject, yearNum, prompt, options);
    if (seenHashes.has(sourceHash)) {
      issues.push({
        row: rowNum,
        severity: "warning",
        message: `Question "${q._id ?? rowNum}": duplicate in batch (skipped).`,
      });
      continue;
    }
    seenHashes.add(sourceHash);

    const rawDiff = String(q.difficulty ?? "medium").trim().toLowerCase();
    const difficulty: "easy" | "medium" | "hard" =
      rawDiff === "easy" || rawDiff === "hard" ? rawDiff : "medium";
    const topic = normalizeTopic(q.topic, q.subtopic);
    const questionType = normalizeQuestionType(
      q.questionType,
      topic,
      Boolean(passageKey)
    );
    const qNum = String(q.number ?? q.questionNumber ?? rowNum).trim();
    const sourceId =
      String(q._id ?? q.id ?? "").trim() ||
      `${subject.slice(0, 3).toUpperCase()}-${yearNum}-${qNum}`;

    validQuestions.push({
      sourceHash,
      sourceId,
      subject,
      year: yearNum,
      topic,
      difficulty,
      questionType,
      passageKey,
      passageTitle: resolvedTitle,
      passageBody: resolvedBody,
      instruction: String(q.instruction ?? "").trim(),
      prompt,
      options,
      correctOption: rawAnswer as OptionKey,
      explanation: String(q.explanation ?? "").trim(),
      imageUrl: q.imageUrl ? String(q.imageUrl).trim() : null,
    });

    byYear[String(yearNum)] = (byYear[String(yearNum)] ?? 0) + 1;
  }

  if (dryRun) {
    return {
      dryRun: true,
      batchHash,
      totalQuestions: parsed.questions.length,
      validCount: validQuestions.length,
      inserted: 0,
      updated: 0,
      passagesCount: passagesByKey.size,
      skipped,
      byYear,
      issues,
    };
  }

  let inserted = 0;
  let updated = 0;

  if (isDbConfigured()) {
    await connectDB();

    const passageObjectIds = new Map<string, unknown>();
    for (const [key, doc] of existingDbPassageMap.entries()) {
      passageObjectIds.set(key, doc._id);
    }

    const passageEntries = [...passagesByKey.entries()];
    if (passageEntries.length > 0) {
      await Passage.bulkWrite(
        passageEntries.map(([key, p]) => ({
          updateOne: {
            filter: { sourceKey: key },
            update: {
              $set: {
                sourceKey: key,
                subject: p.subject,
                year: p.year,
                title: p.title,
                body: p.body,
              },
            },
            upsert: true,
          },
        })),
        { ordered: false }
      );

      const savedPassages = await Passage.find({
        sourceKey: { $in: passageEntries.map(([key]) => key) },
      })
        .select("_id sourceKey")
        .lean();
      for (const doc of savedPassages) {
        passageObjectIds.set(doc.sourceKey, doc._id);
      }
    }

    if (validQuestions.length > 0) {
      const bulkResult = await Question.bulkWrite(
        validQuestions.map((q) => ({
          updateOne: {
            filter: { sourceHash: q.sourceHash },
            update: {
              $set: {
                sourceHash: q.sourceHash,
                sourceId: q.sourceId,
                sourceFile: `admin-json-import:${batchHash}`,
                subject: q.subject,
                year: q.year,
                topic: q.topic,
                difficulty: q.difficulty,
                questionType: q.questionType,
                passageId: q.passageKey
                  ? (passageObjectIds.get(q.passageKey) ?? null)
                  : null,
                instruction: q.instruction,
                prompt: q.prompt,
                imageUrl: q.imageUrl,
                options: q.options,
                correctOption: q.correctOption,
                explanation: q.explanation,
                isActive: true,
              },
            },
            upsert: true,
          },
        })),
        { ordered: false }
      );
      inserted = bulkResult.upsertedCount ?? 0;
      updated = bulkResult.matchedCount ?? 0;
    }
  } else {
    const existingList = readLocalImportedQuestions();
    const byHash = new Map(existingList.map((q) => [q.sourceHash, q]));
    for (const q of validQuestions) {
      if (byHash.has(q.sourceHash)) updated++;
      else inserted++;
      byHash.set(q.sourceHash, q);
    }
    writeLocalImportedQuestions([...byHash.values()]);
  }

  await appendAuditLog({
    adminId: input.adminId,
    action: "IMPORT_JSON_QUESTIONS",
    targetType: "QuestionBank",
    targetId: `json-import:${batchHash}`,
    reason: `Imported ${inserted} new and updated ${updated} questions via JSON/JSONL`,
    after: {
      batchHash,
      inserted,
      updated,
      byYear,
      skipped,
      passagesCount: passagesByKey.size,
    },
  });

  return {
    dryRun: false,
    batchHash,
    totalQuestions: parsed.questions.length,
    validCount: validQuestions.length,
    inserted,
    updated,
    passagesCount: passagesByKey.size,
    skipped,
    byYear,
    issues,
  };
}
