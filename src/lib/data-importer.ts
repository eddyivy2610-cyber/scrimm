import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { connectDB } from "@/lib/db";
import { ImportBatch } from "@/models/ImportBatch";
import { Passage } from "@/models/Passage";
import { OPTION_KEYS, Question, type OptionKey } from "@/models/Question";

export type IssueCode =
  | "missing_answer"
  | "invalid_answer"
  | "missing_prompt"
  | "invalid_options"
  | "missing_subject"
  | "invalid_year"
  | "duplicate_question"
  | "broken_image"
  | "missing_passage"
  | "invalid_json";

export interface ImportIssue {
  file: string;
  index: number;
  code: IssueCode;
  message: string;
  severity: "error" | "warning";
}

export interface RawPassage {
  title?: string;
  body?: string;
  text?: string;
}

export interface RawQuestion {
  id?: string | number;
  sourceId?: string;
  subject?: string;
  year?: number | string;
  examBody?: string;
  topic?: string;
  questionType?: "objective" | "comprehension" | "cloze";
  passageKey?: string;
  passageId?: string;
  passageTitle?: string;
  passageText?: string;
  passage?: string | RawPassage;
  instruction?: string;
  prompt?: string;
  question?: string;
  imageUrl?: string | null;
  image?: string | null;
  options?: Record<string, unknown> | unknown[];
  correctOption?: unknown;
  answer?: unknown;
  explanation?: string;
  isActive?: boolean;
}

export interface ValidatedPassage {
  sourceKey: string;
  subject: string;
  year: number;
  title: string;
  body: string;
}

export interface ValidatedQuestion {
  sourceHash: string;
  sourceId?: string;
  sourceFile: string;
  subject: string;
  year: number;
  examBody: string;
  topic: string;
  questionType: "objective" | "comprehension" | "cloze";
  passageSourceKey: string | null;
  instruction: string;
  prompt: string;
  imageUrl: string | null;
  options: Record<OptionKey, string>;
  correctOption: OptionKey;
  explanation: string;
  isActive: boolean;
}

export interface FileInspectionSummary {
  file: string;
  totalRecords: number;
  validRecords: number;
  errorCount: number;
  warningCount: number;
  subjects: string[];
  years: number[];
  passageCount: number;
  imageCount: number;
  mathCount: number;
}

export interface InspectionReport {
  dataDir: string;
  totalFiles: number;
  totalScanned: number;
  validCount: number;
  errorCount: number;
  warningCount: number;
  detectedFields: string[];
  bySubject: Record<string, { total: number; years: Record<number, number> }>;
  files: FileInspectionSummary[];
  issues: ImportIssue[];
  passages: ValidatedPassage[];
  validQuestions: ValidatedQuestion[];
}

export interface ImportOptions {
  dataDir?: string;
  publicDir?: string;
  dryRun?: boolean;
  uri?: string;
  skipConnect?: boolean;
}

export interface ImportSummary {
  dryRun: boolean;
  totalFiles: number;
  totalScanned: number;
  validCount: number;
  inserted: number;
  updated: number;
  unchanged: number;
  skipped: number;
  passagesUpserted: number;
  issues: ImportIssue[];
}

const SUBJECT_ALIASES: Record<string, string> = {
  english: "English",
  "use of english": "English",
  "english language": "English",
  mathematics: "Mathematics",
  maths: "Mathematics",
  math: "Mathematics",
  physics: "Physics",
  chemistry: "Chemistry",
  biology: "Biology",
  economics: "Economics",
  government: "Government",
  literature: "Literature in English",
  "literature in english": "Literature in English",
  crs: "CRS",
  irs: "IRS",
  commerce: "Commerce",
  accounting: "Accounting",
};

const MATH_PATTERN = /\$\$[\s\S]+?\$\$|\$[^$\n]+?\$|\\frac|\\sqrt|\\int|\\sum|\\rightarrow/;

export function canonicalSubject(raw: string): string {
  const trimmed = raw.trim();
  const mapped = SUBJECT_ALIASES[trimmed.toLowerCase()];
  return mapped ?? trimmed;
}

function normalizeForHash(value: string): string {
  return value.replace(/\s+/g, " ").trim().toLowerCase();
}

export function computeQuestionHash(input: {
  subject: string;
  year: number;
  prompt: string;
  options: Record<OptionKey, string>;
}): string {
  const canonical = [
    normalizeForHash(input.subject),
    String(input.year),
    normalizeForHash(input.prompt),
    ...OPTION_KEYS.map((key) => normalizeForHash(input.options[key])),
  ].join("|");
  return crypto.createHash("sha256").update(canonical).digest("hex");
}

function parseOptions(rawOptions: unknown): Record<OptionKey, string> | null {
  if (!rawOptions || typeof rawOptions !== "object") {
    return null;
  }

  if (Array.isArray(rawOptions)) {
    if (rawOptions.length < 4) return null;
    const mapped: Partial<Record<OptionKey, string>> = {};
    for (let i = 0; i < 4; i++) {
      const val = rawOptions[i];
      if (typeof val !== "string" || val.trim().length === 0) return null;
      mapped[OPTION_KEYS[i]] = val;
    }
    return mapped as Record<OptionKey, string>;
  }

  const record = rawOptions as Record<string, unknown>;
  const result: Partial<Record<OptionKey, string>> = {};
  for (const key of OPTION_KEYS) {
    const val = record[key] ?? record[key.toLowerCase()];
    if (typeof val !== "string" || val.trim().length === 0) {
      return null;
    }
    result[key] = val;
  }
  return result as Record<OptionKey, string>;
}

function parseCorrectOption(raw: unknown): {
  value: OptionKey | null;
  missing: boolean;
} {
  if (raw === undefined || raw === null) {
    return { value: null, missing: true };
  }
  const str = String(raw).trim().toUpperCase();
  if (str.length === 0) {
    return { value: null, missing: true };
  }
  if ((OPTION_KEYS as readonly string[]).includes(str)) {
    return { value: str as OptionKey, missing: false };
  }
  return { value: null, missing: false };
}

function resolveLocalImagePath(imageUrl: string, publicDir: string): string | null {
  if (/^https?:\/\//i.test(imageUrl) || imageUrl.startsWith("data:")) {
    return null;
  }
  const cleaned = imageUrl.replace(/^\/+/, "");
  return path.resolve(publicDir, cleaned);
}

function extractFilePayload(parsed: unknown): {
  fileSubject?: string;
  fileYear?: number;
  filePassages: Record<string, RawPassage>;
  questions: RawQuestion[];
} {
  if (Array.isArray(parsed)) {
    return { filePassages: {}, questions: parsed as RawQuestion[] };
  }
  if (parsed && typeof parsed === "object") {
    const obj = parsed as Record<string, unknown>;
    const questions = Array.isArray(obj.questions)
      ? (obj.questions as RawQuestion[])
      : Array.isArray(obj.data)
        ? (obj.data as RawQuestion[])
        : [];
    const filePassages =
      obj.passages && typeof obj.passages === "object" && !Array.isArray(obj.passages)
        ? (obj.passages as Record<string, RawPassage>)
        : {};
    const fileSubject =
      typeof obj.subject === "string" ? obj.subject : undefined;
    const fileYear =
      typeof obj.year === "number"
        ? obj.year
        : typeof obj.year === "string" && /^\d{4}$/.test(obj.year)
          ? Number(obj.year)
          : undefined;

    return { fileSubject, fileYear, filePassages, questions };
  }
  return { filePassages: {}, questions: [] };
}

/**
 * Scans every JSON file in `dataDir`, inspects structure and reports missing answers,
 * invalid options, duplicates, missing passages, and broken local images without
 * modifying or inventing any question or answer text.
 */
export function inspectDataDirectory(
  dataDir = path.resolve(process.cwd(), "data"),
  publicDir = path.resolve(process.cwd(), "public")
): InspectionReport {
  const issues: ImportIssue[] = [];
  const filesSummary: FileInspectionSummary[] = [];
  const validQuestions: ValidatedQuestion[] = [];
  const passageMap = new Map<string, ValidatedPassage>();
  const seenHashes = new Map<string, { file: string; index: number }>();
  const detectedFieldsSet = new Set<string>();
  const bySubject: Record<string, { total: number; years: Record<number, number> }> = {};

  if (!fs.existsSync(/*turbopackIgnore: true*/ dataDir)) {
    return {
      dataDir,
      totalFiles: 0,
      totalScanned: 0,
      validCount: 0,
      errorCount: 0,
      warningCount: 0,
      detectedFields: [],
      bySubject: {},
      files: [],
      issues: [],
      passages: [],
      validQuestions: [],
    };
  }

  const jsonFiles = fs
    .readdirSync(/*turbopackIgnore: true*/ dataDir)
    .filter((name) => name.toLowerCase().endsWith(".json"))
    .sort();

  let totalScanned = 0;

  for (const fileName of jsonFiles) {
    const filePath = path.join(/*turbopackIgnore: true*/ dataDir, fileName);
    const relFile = path.join("data", fileName).replace(/\\/g, "/");
    let parsed: unknown;

    try {
      const rawContent = fs.readFileSync(/*turbopackIgnore: true*/ filePath, "utf8");
      parsed = JSON.parse(rawContent);
    } catch (err) {
      issues.push({
        file: relFile,
        index: -1,
        code: "invalid_json",
        message: `Failed to parse JSON: ${err instanceof Error ? err.message : String(err)}`,
        severity: "error",
      });
      filesSummary.push({
        file: relFile,
        totalRecords: 0,
        validRecords: 0,
        errorCount: 1,
        warningCount: 0,
        subjects: [],
        years: [],
        passageCount: 0,
        imageCount: 0,
        mathCount: 0,
      });
      continue;
    }

    const { fileSubject, fileYear, filePassages, questions } = extractFilePayload(parsed);
    const fileSubjects = new Set<string>();
    const fileYears = new Set<number>();
    const filePassageKeys = new Set<string>();
    let validInFile = 0;
    let errorsInFile = 0;
    const warningsInFile = 0;
    let imageCount = 0;
    let mathCount = 0;

    for (let i = 0; i < questions.length; i++) {
      totalScanned++;
      const q = questions[i];
      if (q && typeof q === "object") {
        Object.keys(q).forEach((k) => detectedFieldsSet.add(k));
      }

      const rawSubject = q?.subject ?? fileSubject;
      if (!rawSubject || typeof rawSubject !== "string" || rawSubject.trim().length === 0) {
        issues.push({
          file: relFile,
          index: i,
          code: "missing_subject",
          message: "Question is missing a valid subject.",
          severity: "error",
        });
        errorsInFile++;
        continue;
      }
      const subject = canonicalSubject(rawSubject);
      fileSubjects.add(subject);

      const rawYear = q?.year ?? fileYear;
      const year = typeof rawYear === "number" ? rawYear : Number(rawYear);
      if (!Number.isInteger(year) || year < 1978 || year > 2100) {
        issues.push({
          file: relFile,
          index: i,
          code: "invalid_year",
          message: `Invalid exam year: ${String(rawYear)}`,
          severity: "error",
        });
        errorsInFile++;
        continue;
      }
      fileYears.add(year);

      const prompt = typeof q?.prompt === "string" ? q.prompt : typeof q?.question === "string" ? q.question : "";
      if (prompt.trim().length === 0) {
        issues.push({
          file: relFile,
          index: i,
          code: "missing_prompt",
          message: "Question prompt is empty.",
          severity: "error",
        });
        errorsInFile++;
        continue;
      }

      const options = parseOptions(q?.options);
      if (!options) {
        issues.push({
          file: relFile,
          index: i,
          code: "invalid_options",
          message: "Options must contain non-empty A, B, C, and D strings.",
          severity: "error",
        });
        errorsInFile++;
        continue;
      }

      const answerCheck = parseCorrectOption(q?.correctOption ?? q?.answer);
      if (!answerCheck.value) {
        issues.push({
          file: relFile,
          index: i,
          code: answerCheck.missing ? "missing_answer" : "invalid_answer",
          message: answerCheck.missing
            ? "Missing correctOption/answer."
            : `Invalid correctOption '${String(q?.correctOption ?? q?.answer)}' (expected A-D).`,
          severity: "error",
        });
        errorsInFile++;
        continue;
      }

      // Check broken local image reference
      const rawImage = (q?.imageUrl ?? q?.image ?? null) || null;
      if (rawImage) {
        imageCount++;
        const diskPath = resolveLocalImagePath(rawImage, publicDir);
        if (diskPath && !fs.existsSync(/*turbopackIgnore: true*/ diskPath)) {
          issues.push({
            file: relFile,
            index: i,
            code: "broken_image",
            message: `Referenced image file not found: ${rawImage}`,
            severity: "error",
          });
          errorsInFile++;
          continue;
        }
      }

      // Resolve optional passage reference or inline passage
      let passageSourceKey: string | null = null;
      const rawPassageRef = q?.passageKey ?? q?.passageId;
      const inlinePassageBody =
        typeof q?.passageText === "string"
          ? q.passageText
          : typeof q?.passage === "string"
            ? q.passage
            : q?.passage && typeof q.passage === "object"
              ? (q.passage.body ?? q.passage.text ?? "")
              : "";

      if (rawPassageRef) {
        const key = `${subject.toLowerCase()}::${year}::${rawPassageRef}`;
        const fromFile = filePassages[rawPassageRef];
        const body = inlinePassageBody || fromFile?.body || fromFile?.text || "";
        if (!body.trim()) {
          issues.push({
            file: relFile,
            index: i,
            code: "missing_passage",
            message: `Passage key '${rawPassageRef}' has no passage body.`,
            severity: "error",
          });
          errorsInFile++;
          continue;
        }
        const title =
          q?.passageTitle ??
          (q?.passage && typeof q.passage === "object" ? q.passage.title : undefined) ??
          fromFile?.title ??
          "";
        if (!passageMap.has(key)) {
          passageMap.set(key, {
            sourceKey: key,
            subject,
            year,
            title,
            body,
          });
        }
        filePassageKeys.add(key);
        passageSourceKey = key;
      } else if (inlinePassageBody.trim().length > 0) {
        const inlineHash = crypto
          .createHash("sha256")
          .update(`${subject}|${year}|${inlinePassageBody}`)
          .digest("hex")
          .slice(0, 12);
        const key = `${subject.toLowerCase()}::${year}::inline-${inlineHash}`;
        if (!passageMap.has(key)) {
          passageMap.set(key, {
            sourceKey: key,
            subject,
            year,
            title: q?.passageTitle ?? "",
            body: inlinePassageBody,
          });
        }
        filePassageKeys.add(key);
        passageSourceKey = key;
      }

      const sourceHash = computeQuestionHash({ subject, year, prompt, options });
      const prev = seenHashes.get(sourceHash);
      if (prev) {
        issues.push({
          file: relFile,
          index: i,
          code: "duplicate_question",
          message: `Duplicate of ${prev.file}#${prev.index}`,
          severity: "error",
        });
        errorsInFile++;
        continue;
      }
      seenHashes.set(sourceHash, { file: relFile, index: i });

      const combinedText = `${prompt} ${options.A} ${options.B} ${options.C} ${options.D}`;
      if (MATH_PATTERN.test(combinedText)) {
        mathCount++;
      }

      const sourceId =
        q?.sourceId ?? (q?.id !== undefined ? String(q.id) : undefined);

      validQuestions.push({
        sourceHash,
        sourceId,
        sourceFile: relFile,
        subject,
        year,
        examBody: typeof q?.examBody === "string" && q.examBody.trim() ? q.examBody.trim() : "JAMB",
        topic: typeof q?.topic === "string" ? q.topic.trim() : "",
        questionType:
          q?.questionType ??
          (passageSourceKey ? "comprehension" : "objective"),
        passageSourceKey,
        instruction: typeof q?.instruction === "string" ? q.instruction : "",
        prompt,
        imageUrl: rawImage,
        options,
        correctOption: answerCheck.value,
        explanation: typeof q?.explanation === "string" ? q.explanation : "",
        isActive: q?.isActive ?? true,
      });

      if (!bySubject[subject]) {
        bySubject[subject] = { total: 0, years: {} };
      }
      bySubject[subject].total++;
      bySubject[subject].years[year] = (bySubject[subject].years[year] ?? 0) + 1;
      validInFile++;
    }

    filesSummary.push({
      file: relFile,
      totalRecords: questions.length,
      validRecords: validInFile,
      errorCount: errorsInFile,
      warningCount: warningsInFile,
      subjects: [...fileSubjects].sort(),
      years: [...fileYears].sort((a, b) => a - b),
      passageCount: filePassageKeys.size,
      imageCount,
      mathCount,
    });
  }

  const errorCount = issues.filter((issue) => issue.severity === "error").length;
  const warningCount = issues.filter((issue) => issue.severity === "warning").length;

  return {
    dataDir,
    totalFiles: jsonFiles.length,
    totalScanned,
    validCount: validQuestions.length,
    errorCount,
    warningCount,
    detectedFields: [...detectedFieldsSet].sort(),
    bySubject,
    files: filesSummary,
    issues,
    passages: [...passageMap.values()],
    validQuestions,
  };
}

/**
 * Repeatable, idempotent importer. Upserts passages by `sourceKey` and questions
 * by `sourceHash`, skipping invalid records without mutating or inventing data.
 */
export async function importDataDirectory(
  options: ImportOptions = {}
): Promise<ImportSummary> {
  const dataDir = options.dataDir ?? path.resolve(process.cwd(), "data");
  const publicDir = options.publicDir ?? path.resolve(process.cwd(), "public");
  const dryRun = options.dryRun ?? false;

  const report = inspectDataDirectory(dataDir, publicDir);

  if (dryRun) {
    return {
      dryRun: true,
      totalFiles: report.totalFiles,
      totalScanned: report.totalScanned,
      validCount: report.validCount,
      inserted: 0,
      updated: 0,
      unchanged: 0,
      skipped: report.totalScanned - report.validCount,
      passagesUpserted: 0,
      issues: report.issues,
    };
  }

  if (!options.skipConnect) {
    await connectDB(options.uri);
  }

  const passageObjectIds = new Map<string, string>();
  let passagesUpserted = 0;

  for (const p of report.passages) {
    const doc = await Passage.findOneAndUpdate(
      { sourceKey: p.sourceKey },
      {
        $set: {
          subject: p.subject,
          year: p.year,
          title: p.title,
          body: p.body,
        },
      },
      { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
    );
    passageObjectIds.set(p.sourceKey, String(doc._id));
    passagesUpserted++;
  }

  let inserted = 0;
  let updated = 0;
  let unchanged = 0;

  const existingDocs = await Question.find({
    sourceHash: { $in: report.validQuestions.map((q) => q.sourceHash) },
  }).select("+correctOption +explanation");

  const existingByHash = new Map(existingDocs.map((d) => [d.sourceHash, d]));

  for (const q of report.validQuestions) {
    const passageId = q.passageSourceKey
      ? passageObjectIds.get(q.passageSourceKey) ?? null
      : null;

    const existing = existingByHash.get(q.sourceHash);
    if (!existing) {
      await Question.create({
        sourceHash: q.sourceHash,
        sourceId: q.sourceId,
        sourceFile: q.sourceFile,
        subject: q.subject,
        year: q.year,
        examBody: q.examBody,
        topic: q.topic,
        questionType: q.questionType,
        passageId,
        instruction: q.instruction,
        prompt: q.prompt,
        imageUrl: q.imageUrl,
        options: q.options,
        correctOption: q.correctOption,
        explanation: q.explanation,
        isActive: q.isActive,
      });
      inserted++;
      continue;
    }

    const existingPassageId = existing.passageId ? String(existing.passageId) : null;
    const isSame =
      existing.sourceId === q.sourceId &&
      existing.sourceFile === q.sourceFile &&
      existing.topic === q.topic &&
      existing.questionType === q.questionType &&
      existingPassageId === passageId &&
      existing.instruction === q.instruction &&
      existing.imageUrl === q.imageUrl &&
      existing.correctOption === q.correctOption &&
      existing.explanation === q.explanation &&
      existing.isActive === q.isActive;

    if (isSame) {
      unchanged++;
    } else {
      existing.sourceId = q.sourceId;
      existing.sourceFile = q.sourceFile;
      existing.topic = q.topic;
      existing.questionType = q.questionType;
      existing.passageId = passageId as unknown as typeof existing.passageId;
      existing.instruction = q.instruction;
      existing.imageUrl = q.imageUrl;
      existing.correctOption = q.correctOption;
      existing.explanation = q.explanation;
      existing.isActive = q.isActive;
      await existing.save();
      updated++;
    }
  }

  const skipped = report.totalScanned - report.validCount;

  await ImportBatch.create({
    sourceDir: dataDir,
    dryRun: false,
    totalFiles: report.totalFiles,
    totalScanned: report.totalScanned,
    validCount: report.validCount,
    inserted,
    updated,
    unchanged,
    skipped,
    passagesUpserted,
    issues: report.issues,
  });

  return {
    dryRun: false,
    totalFiles: report.totalFiles,
    totalScanned: report.totalScanned,
    validCount: report.validCount,
    inserted,
    updated,
    unchanged,
    skipped,
    passagesUpserted,
    issues: report.issues,
  };
}
