import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { connectDB } from "@/lib/db";
import { appendAuditLog } from "@/lib/exam-store";
import { Passage } from "@/models/Passage";
import { OPTION_KEYS, Question, type OptionKey } from "@/models/Question";

export const CSV_TEMPLATE_HEADERS = [
  "subject",
  "year",
  "question_number",
  "topic",
  "difficulty",
  "question_type",
  "passage_id",
  "passage_title",
  "passage_body",
  "instruction",
  "prompt",
  "option_a",
  "option_b",
  "option_c",
  "option_d",
  "correct_option",
  "explanation",
  "image_url",
] as const;

export interface CsvImportIssue {
  row: number;
  severity: "error" | "warning";
  message: string;
}

export interface ParsedCsvQuestion {
  sourceHash: string;
  sourceId: string;
  subject: string;
  year: number;
  topic: string;
  difficulty: "easy" | "medium" | "hard";
  questionType: "objective" | "comprehension" | "cloze";
  passageKey: string | null;
  passageTitle: string;
  passageBody: string;
  instruction: string;
  prompt: string;
  options: Record<OptionKey, string>;
  correctOption: OptionKey;
  explanation: string;
  imageUrl: string | null;
}

export interface CsvImportReport {
  dryRun: boolean;
  totalRows: number;
  validCount: number;
  inserted: number;
  updated: number;
  passagesCount: number;
  byYear: Record<string, number>;
  issues: CsvImportIssue[];
}

export function generateCsvTemplate(): string {
  const header = CSV_TEMPLATE_HEADERS.join(",");
  const sampleRow = [
    "English",
    "2018",
    "1",
    "Comprehension",
    "medium",
    "comprehension",
    "ENG-2018-P1",
    "PASSAGE I",
    '"Sample passage text goes here. Leave passage_body blank on subsequent rows sharing the same passage_id."',
    '"Read the passage carefully and answer the questions that follow."',
    '"According to the passage, what is the main idea?"',
    '"Option A text"',
    '"Option B text"',
    '"Option C text"',
    '"Option D text"',
    "B",
    '"Brief explanation of why B is correct."',
    "",
  ].join(",");
  return `${header}\n${sampleRow}\n`;
}

/**
 * RFC-4180 compliant CSV parser supporting quoted fields, escaped `""`, and multiline cells.
 */
export function parseCsvRows(csvText: string): string[][] {
  const cleaned = csvText.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    const next = cleaned[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\r" && next === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      i++;
    } else if (ch === "\n" || ch === "\r") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows.filter((r) => r.some((cell) => cell.trim() !== ""));
}

function normalizeSubjectName(raw: string): string {
  const s = raw.trim();
  const lower = s.toLowerCase();
  if (lower === "english" || lower === "use of english") return "English";
  if (lower === "math" || lower === "maths" || lower === "mathematics") {
    return "Mathematics";
  }
  return s;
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

function isDbConfigured(): boolean {
  return Boolean(process.env.MONGODB_URI && process.env.MONGODB_URI.trim());
}

export function getLocalImportedBankPath(): string {
  const override = process.env.SCRIMM_LOCAL_IMPORTED_BANK_FILE?.trim();
  if (override) return override;
  return path.resolve(
    /*turbopackIgnore: true*/ process.cwd(),
    ".scrimm-dev",
    "imported-questions.json"
  );
}

export function readLocalImportedQuestions(): ParsedCsvQuestion[] {
  const filePath = getLocalImportedBankPath();
  if (!fs.existsSync(/*turbopackIgnore: true*/ filePath)) return [];
  try {
    const parsed = JSON.parse(
      fs.readFileSync(/*turbopackIgnore: true*/ filePath, "utf8")
    );
    return Array.isArray(parsed) ? (parsed as ParsedCsvQuestion[]) : [];
  } catch {
    return [];
  }
}

export function writeLocalImportedQuestions(items: ParsedCsvQuestion[]): void {
  const filePath = getLocalImportedBankPath();
  const dir = path.dirname(filePath);
  if (!fs.existsSync(/*turbopackIgnore: true*/ dir)) {
    fs.mkdirSync(/*turbopackIgnore: true*/ dir, { recursive: true });
  }
  fs.writeFileSync(
    /*turbopackIgnore: true*/ filePath,
    JSON.stringify(items, null, 2),
    "utf8"
  );
}

/**
 * Validates (dryRun=true) or imports (dryRun=false) questions from CSV text.
 * Never invents or alters answers; rows with missing fields/invalid keys are reported as errors.
 */
export async function importQuestionsFromCsv(input: {
  csvText: string;
  adminId: string;
  dryRun?: boolean;
}): Promise<CsvImportReport> {
  const dryRun = Boolean(input.dryRun);
  const rows = parseCsvRows(input.csvText);
  const issues: CsvImportIssue[] = [];

  if (rows.length < 2) {
    return {
      dryRun,
      totalRows: 0,
      validCount: 0,
      inserted: 0,
      updated: 0,
      passagesCount: 0,
      byYear: {},
      issues: [
        {
          row: 1,
          severity: "error",
          message: "CSV must include a header row and at least one question row.",
        },
      ],
    };
  }

  const headers = rows[0].map((h) => h.trim().toLowerCase());
  const colIndex = new Map<string, number>();
  headers.forEach((h, i) => colIndex.set(h, i));

  const requiredCols = [
    "subject",
    "year",
    "prompt",
    "option_a",
    "option_b",
    "option_c",
    "option_d",
    "correct_option",
  ];
  for (const col of requiredCols) {
    if (!colIndex.has(col)) {
      issues.push({
        row: 1,
        severity: "error",
        message: `Missing required CSV column: "${col}".`,
      });
    }
  }

  if (issues.some((i) => i.severity === "error")) {
    return {
      dryRun,
      totalRows: rows.length - 1,
      validCount: 0,
      inserted: 0,
      updated: 0,
      passagesCount: 0,
      byYear: {},
      issues,
    };
  }

  const getCell = (row: string[], col: string): string => {
    const idx = colIndex.get(col);
    return idx !== undefined && idx < row.length ? row[idx].trim() : "";
  };

  // Track passages defined earlier in the same CSV so subsequent rows can reference by passage_id
  const passagesByKey = new Map<
    string,
    { subject: string; year: number; title: string; body: string }
  >();
  const seenHashes = new Set<string>();
  const validQuestions: ParsedCsvQuestion[] = [];
  const byYear: Record<string, number> = {};

  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    const rowNum = r + 1;

    const subject = normalizeSubjectName(getCell(row, "subject"));
    const yearNum = Number(getCell(row, "year"));
    const prompt = getCell(row, "prompt");
    const optA = getCell(row, "option_a");
    const optB = getCell(row, "option_b");
    const optC = getCell(row, "option_c");
    const optD = getCell(row, "option_d");
    const rawCorrect = getCell(row, "correct_option").toUpperCase();

    if (!subject) {
      issues.push({ row: rowNum, severity: "error", message: "Missing subject." });
      continue;
    }
    if (!Number.isInteger(yearNum) || yearNum < 1970 || yearNum > 2100) {
      issues.push({
        row: rowNum,
        severity: "error",
        message: `Invalid year "${getCell(row, "year")}".`,
      });
      continue;
    }
    if (!prompt) {
      issues.push({ row: rowNum, severity: "error", message: "Missing question prompt." });
      continue;
    }
    if (!optA || !optB || !optC || !optD) {
      issues.push({
        row: rowNum,
        severity: "error",
        message: "All four options (option_a through option_d) are required.",
      });
      continue;
    }
    if (!OPTION_KEYS.includes(rawCorrect as OptionKey)) {
      issues.push({
        row: rowNum,
        severity: "error",
        message: `Invalid or missing correct_option "${rawCorrect}" (must be A, B, C, or D).`,
      });
      continue;
    }

    const options: Record<OptionKey, string> = {
      A: optA,
      B: optB,
      C: optC,
      D: optD,
    };
    const sourceHash = computeSourceHash(subject, yearNum, prompt, options);
    if (seenHashes.has(sourceHash)) {
      issues.push({
        row: rowNum,
        severity: "warning",
        message: "Duplicate question skipped within CSV.",
      });
      continue;
    }
    seenHashes.add(sourceHash);

    const rawDiff = getCell(row, "difficulty").toLowerCase();
    const difficulty: "easy" | "medium" | "hard" =
      rawDiff === "easy" || rawDiff === "hard" ? rawDiff : "medium";

    const rawType = getCell(row, "question_type").toLowerCase();
    const questionType: "objective" | "comprehension" | "cloze" =
      rawType === "comprehension" || rawType === "cloze" ? rawType : "objective";

    const rawPassageId = getCell(row, "passage_id");
    const passageTitle = getCell(row, "passage_title");
    const passageBody = getCell(row, "passage_body");
    let passageKey: string | null = null;
    let resolvedTitle = passageTitle;
    let resolvedBody = passageBody;

    if (rawPassageId) {
      passageKey = `${subject.toLowerCase()}::${yearNum}::${rawPassageId.toLowerCase()}`;
      if (passageBody) {
        passagesByKey.set(passageKey, {
          subject,
          year: yearNum,
          title: passageTitle || rawPassageId,
          body: passageBody,
        });
      } else {
        const existingP = passagesByKey.get(passageKey);
        if (existingP) {
          resolvedTitle = existingP.title;
          resolvedBody = existingP.body;
        } else {
          issues.push({
            row: rowNum,
            severity: "warning",
            message: `passage_id "${rawPassageId}" has no passage_body on this or an earlier row.`,
          });
        }
      }
    }

    const qNum = getCell(row, "question_number");
    const sourceId = qNum
      ? `${subject.slice(0, 3).toUpperCase()}-${yearNum}-Q${qNum}`
      : `${subject.slice(0, 3).toUpperCase()}-${yearNum}-${r}`;

    validQuestions.push({
      sourceHash,
      sourceId,
      subject,
      year: yearNum,
      topic: getCell(row, "topic"),
      difficulty,
      questionType,
      passageKey,
      passageTitle: resolvedTitle,
      passageBody: resolvedBody,
      instruction: getCell(row, "instruction"),
      prompt,
      options,
      correctOption: rawCorrect as OptionKey,
      explanation: getCell(row, "explanation"),
      imageUrl: getCell(row, "image_url") || null,
    });

    byYear[String(yearNum)] = (byYear[String(yearNum)] ?? 0) + 1;
  }

  if (dryRun) {
    return {
      dryRun: true,
      totalRows: rows.length - 1,
      validCount: validQuestions.length,
      inserted: 0,
      updated: 0,
      passagesCount: passagesByKey.size,
      byYear,
      issues,
    };
  }

  let inserted = 0;
  let updated = 0;

  if (isDbConfigured()) {
    await connectDB();

    const passageObjectIds = new Map<string, unknown>();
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
                sourceFile: "admin-csv-import",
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
    action: "IMPORT_CSV_QUESTIONS",
    targetType: "QuestionBank",
    targetId: "csv-import",
    reason: `Imported ${inserted} new and updated ${updated} questions via CSV`,
    after: { inserted, updated, byYear, passagesCount: passagesByKey.size },
  });

  return {
    dryRun: false,
    totalRows: rows.length - 1,
    validCount: validQuestions.length,
    inserted,
    updated,
    passagesCount: passagesByKey.size,
    byYear,
    issues,
  };
}
