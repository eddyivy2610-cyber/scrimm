import fs from "node:fs";
import path from "node:path";
import {
  CSV_TEMPLATE_HEADERS,
  importQuestionsFromCsv,
  parseCsvRows,
} from "../src/lib/csv-importer";

const RAW_CSV_PATH =
  process.argv[2] ??
  "C:/Users/USER/.gemini/antigravity/brain/2d88b0b6-45c4-4eca-8329-1ac4bcf09859/.user_uploaded/media_1797527501381_5318e68e.csv";

const OUT_READY_PATH = path.resolve(
  process.cwd(),
  "data",
  "english-2015-2020-ready.csv"
);
const OUT_REVIEW_PATH = path.resolve(
  process.cwd(),
  "data",
  "english-2015-2020-needs-review.csv"
);

function csvEscape(val: string): string {
  const s = val ?? "";
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function normalizeOcrChars(text: string): string {
  return text
    .replace(/\u0410/g, "A") // Cyrillic А
    .replace(/\u0412/g, "B") // Cyrillic В
    .replace(/\u0421/g, "C") // Cyrillic С
    .replace(/\u0422/g, "T") // Cyrillic Т
    .replace(/\u0106/g, "C") // Ć
    .replace(/\u0100/g, "A") // Ā
    .replace(/\u0430/g, "a")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'");
}

function stripWatermarkNoise(text: string): string {
  let s = normalizeOcrChars(text);
  // Remove multi-token myschoolgist watermark fragments safely (never strip standalone "from")
  s = s.replace(/\bwww\.m\b/gi, " ");
  s = s.replace(/\bgis\s+t\.co\b/gi, " ");
  s = s.replace(/\bt\.co\b/gi, " ");
  s = s.replace(/\bgis\b/gi, " ");
  s = s.replace(/\bm\s+ysc\s+ho\s+ol\b/gi, " ");
  s = s.replace(/\bm\s+ysc\s+ho\b/gi, " ");
  s = s.replace(/\bm\s+ysc\b/gi, " ");
  s = s.replace(/\bysc\s+ho\s+ol\b/gi, " ");
  s = s.replace(/\bysc\s+ho\b/gi, " ");
  s = s.replace(/\bho\s+ol\b/gi, " ");
  s = s.replace(/\bysc\b/gi, " ");
  s = s.replace(/\bw\.m\b/gi, " ");
  s = s.replace(/\bww\b/gi, " ");
  s = s.replace(/\bSUCCESS\s+ol\s+USE OF ENGLISH\b/gi, " ");
  s = s.replace(/\bUSE OF ENGLISH\b/gi, " ");
  // Remove standalone "ho", "ol", "m" only at token boundaries where clearly watermark noise
  s = s.replace(/\s+\b(?:ho|ol)\b(?=\s|$|[.,?])/g, " ");
  s = s.replace(/^\b(?:ho|ol)\b\s+/g, "");
  s = s.replace(/\s+\bm\b(?=\s|$)/g, " ");
  s = s.replace(/\s+/g, " ").trim();
  return s;
}

const TRAILING_SECTION_REGEX =
  /\s*((?:For\s+this\s+questions?|From\s+the\s+following\s+questions?|From\s+the\s+questions?|In\s+each\s+of\s+questions?|Choose\s+the\s+word\s+or\s+group\s+of\s+words|From\s+the\s+alternative\s+answers|This\s+question\s+\d|The\s+following\s+questions\s+\d|PASSAGE\s+(?:[IVX0-9A-C])\b|LEXIS\s*,?\s*STRUCTURE|LEXIS\s+AND\s+STRUCTURE)[\s\S]*)$/i;

function extractTrailingSection(text: string): {
  clean: string;
  nextInstruction: string | null;
} {
  const match = text.match(TRAILING_SECTION_REGEX);
  if (!match) return { clean: text.trim(), nextInstruction: null };
  const clean = text.slice(0, match.index).trim();
  const trailing = match[1].trim();
  // Only carry forward actual exam instructions (not PASSAGE text or novel headers)
  const isInstruction =
    /^(?:For\s+this\s+questions?|From\s+the\s+following\s+questions?|From\s+the\s+questions?|In\s+each\s+of\s+questions?|Choose\s+the\s+word\s+or\s+group\s+of\s+words|From\s+the\s+alternative\s+answers)/i.test(
      trailing
    ) && !/PASSAGE|Potter|Forcados|Manyika/i.test(trailing);

  const cleanInstruction = trailing
    .replace(/\s+A\.?\s+[A-Za-z][A-Za-z\s-]{0,25}$/, "")
    .replace(/\s+/g, " ")
    .trim();

  return {
    clean,
    nextInstruction: isInstruction ? cleanInstruction : null,
  };
}

function splitPromptAndOptions(rawQuestion: string): {
  prompt: string;
  options: Record<"A" | "B" | "C" | "D", string>;
  hasOptionE: boolean;
} | null {
  const cleaned = stripWatermarkNoise(rawQuestion);
  if (!cleaned) return null;

  // Reject 5-option rows
  const hasOptionE = /\sE\.\s/.test(cleaned);

  // Locate option markers A., B., C., D. (allowing A without period if B., C., D. follow)
  const markerRegex = /(?:^|\s)([A-D])(?:\.|(?=\s+[A-Za-z'"]))\s+/g;
  const matches: Array<{ key: "A" | "B" | "C" | "D"; index: number; end: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = markerRegex.exec(cleaned)) !== null) {
    const key = m[1] as "A" | "B" | "C" | "D";
    // Avoid matching standalone English article "A " unless followed later by B.
    if (key === "A" && !cleaned.slice(m.index, m.index + 4).includes(".")) {
      const rest = cleaned.slice(m.index + m[0].length);
      if (!/\sB\.?\s+/.test(rest)) continue;
    }
    matches.push({ key, index: m.index, end: m.index + m[0].length });
  }

  // Pick the FIRST valid A, B, C, D sequence so a trailing leaked "A. ..." from the next question never overrides the real Option A
  const firstByKey = new Map<"A" | "B" | "C" | "D", { index: number; end: number }>();
  for (const item of matches) {
    if (!firstByKey.has(item.key)) {
      firstByKey.set(item.key, { index: item.index, end: item.end });
    }
  }

  if (
    !firstByKey.has("A") ||
    !firstByKey.has("B") ||
    !firstByKey.has("C") ||
    !firstByKey.has("D")
  ) {
    return null;
  }

  const ordered = (["A", "B", "C", "D"] as const)
    .map((k) => ({ key: k, ...firstByKey.get(k)! }))
    .sort((a, b) => a.index - b.index);

  const prompt = cleaned.slice(0, ordered[0].index).trim();
  const options = {} as Record<"A" | "B" | "C" | "D", string>;

  for (let i = 0; i < ordered.length; i++) {
    const cur = ordered[i];
    const nextStart = i + 1 < ordered.length ? ordered[i + 1].index : cleaned.length;
    let val = cleaned.slice(cur.end, nextStart).trim();
    // Trim trailing E. or leaked next-question "A. ..." on the final option
    val = val.replace(/\s+E\.\s+[\s\S]*$/, "").trim();
    if (i === ordered.length - 1) {
      val = val.replace(/\s+A\.\s+[\s\S]*$/, "").trim();
    }
    options[cur.key] = val;
  }

  if (!prompt || prompt.length < 3) return null;
  if (!options.A || !options.B || !options.C || !options.D) return null;

  return { prompt, options, hasOptionE };
}

function inferTopic(instruction: string, hasPassage: boolean): string {
  if (hasPassage) return "Comprehension";
  const lower = instruction.toLowerCase();
  if (/opposite in meaning/.test(lower)) return "Antonyms";
  if (/nearest in meaning|same meaning/.test(lower)) return "Synonyms";
  if (/best explains|information conveyed/.test(lower)) return "Interpretation";
  if (/vowel|consonant|rhymes|stress|emphatic/.test(lower)) return "Oral English";
  if (/completes the gap|fill the gap/.test(lower)) return "Lexis & Structure";
  return "Lexis & Structure";
}

async function main() {
  const rawText = fs.readFileSync(RAW_CSV_PATH, "utf8");
  const rows = parseCsvRows(rawText);
  if (rows.length < 2) {
    throw new Error("Input CSV is empty.");
  }

  const readyRows: string[][] = [[...CSV_TEMPLATE_HEADERS]];
  const reviewRows: string[][] = [
    ["year", "question_number", "reason", "answer", "raw_question"],
  ];

  const passageMap = new Map<string, { id: string; emitted: boolean }>();
  const passageCountByYear = new Map<string, number>();

  let currentYear = "";
  let activeInstruction = "";

  const stats = {
    total: rows.length - 1,
    ready: 0,
    skippedCheck: 0,
    skippedNovelOrCloze: 0,
    skippedBrokenSplit: 0,
    skippedOptionE: 0,
    byYear: {} as Record<string, number>,
  };

  for (let i = 1; i < rows.length; i++) {
    const cols = rows[i];
    if (cols.length < 6) continue;
    const year = (cols[0] ?? "").trim();
    const qNum = (cols[1] ?? "").trim();
    const rawPassage = stripWatermarkNoise(cols[2] ?? "");
    const rawQuestion = cols[3] ?? "";
    const answer = (cols[4] ?? "").trim().toUpperCase();
    const confidence = (cols[5] ?? "").trim();
    const note = (cols[6] ?? "").trim();

    if (year !== currentYear) {
      currentYear = year;
      activeInstruction = "";
    }

    // Extract any trailing instruction from this row BEFORE deciding whether to skip,
    // so the next section still inherits its instruction!
    const cleanedFull = stripWatermarkNoise(rawQuestion);
    const { clean: withoutTrailing, nextInstruction } =
      extractTrailingSection(cleanedFull);
    const rowInstruction = rawPassage
      ? "Read the passage carefully and answer the questions that follow."
      : activeInstruction;

    if (nextInstruction) {
      activeInstruction = nextInstruction;
    }

    // Skip novel questions explicitly
    if (/Forcados High School|Potter's Wheel|Manyika|IN DEPENCE/i.test(rawQuestion)) {
      stats.skippedNovelOrCloze++;
      continue;
    }

    // Skip inline cloze rows (e.g. "..[A. ... B. ...]") that lack a full passage
    if (/^\s*\.{2,}\s*[\[(]?\s*A\./i.test(withoutTrailing) || /^\s*[\[(]?\s*A\./i.test(withoutTrailing)) {
      stats.skippedNovelOrCloze++;
      reviewRows.push([year, qNum, "Cloze fragment (missing linked cloze passage)", answer, rawQuestion]);
      continue;
    }

    // Skip 5-option E rows
    if (!["A", "B", "C", "D"].includes(answer)) {
      stats.skippedOptionE++;
      reviewRows.push([year, qNum, `Non A-D answer (${answer})`, answer, rawQuestion]);
      continue;
    }

    // Quarantine "Check" rows for manual review
    if (confidence.toLowerCase() !== "confident") {
      stats.skippedCheck++;
      reviewRows.push([year, qNum, `Confidence=Check: ${note}`, answer, rawQuestion]);
      continue;
    }

    const parsed = splitPromptAndOptions(withoutTrailing);
    if (!parsed || parsed.hasOptionE) {
      if (parsed?.hasOptionE) {
        stats.skippedOptionE++;
        reviewRows.push([year, qNum, "5-option (A-E) question", answer, rawQuestion]);
      } else {
        stats.skippedBrokenSplit++;
        reviewRows.push([year, qNum, "Could not cleanly split A-D options", answer, rawQuestion]);
      }
      continue;
    }

    // Final cleanliness check on options (no leftover brackets or embedded next-question options)
    const optionValues = Object.values(parsed.options);
    if (
      optionValues.some(
        (v) =>
          v.length > 220 ||
          /\bB\.\s|\bC\.\s|\bD\.\s/.test(v) ||
          /PASSAGE\s+[IVX0-9A-C]\b/i.test(v)
      )
    ) {
      stats.skippedBrokenSplit++;
      reviewRows.push([year, qNum, "Option contains bleed-over text", answer, rawQuestion]);
      continue;
    }

    // Passage linking
    let passageId = "";
    let passageTitle = "";
    let passageBody = "";
    if (rawPassage) {
      const key = `${year}::${rawPassage.slice(0, 120)}`;
      let entry = passageMap.get(key);
      if (!entry) {
        const nextNum = (passageCountByYear.get(year) ?? 0) + 1;
        passageCountByYear.set(year, nextNum);
        entry = { id: `ENG-${year}-P${nextNum}`, emitted: false };
        passageMap.set(key, entry);
      }
      passageId = entry.id;
      if (!entry.emitted) {
        passageTitle = `Passage ${passageId.split("-P")[1]} (${year})`;
        passageBody = rawPassage;
        entry.emitted = true;
      }
    }

    const topic = inferTopic(rowInstruction, Boolean(rawPassage));
    const questionType = rawPassage ? "comprehension" : "objective";

    readyRows.push([
      "English",
      year,
      qNum,
      topic,
      "medium",
      questionType,
      passageId,
      passageTitle,
      passageBody,
      rowInstruction,
      parsed.prompt,
      parsed.options.A,
      parsed.options.B,
      parsed.options.C,
      parsed.options.D,
      answer,
      "",
      "",
    ]);

    stats.ready++;
    stats.byYear[year] = (stats.byYear[year] ?? 0) + 1;
  }

  const readyCsv =
    readyRows.map((r) => r.map(csvEscape).join(",")).join("\n") + "\n";
  const reviewCsv =
    reviewRows.map((r) => r.map(csvEscape).join(",")).join("\n") + "\n";

  fs.mkdirSync(path.dirname(OUT_READY_PATH), { recursive: true });
  fs.writeFileSync(OUT_READY_PATH, readyCsv, "utf8");
  fs.writeFileSync(OUT_REVIEW_PATH, reviewCsv, "utf8");

  // Validate directly with Scrimm's own CSV importer!
  const validation = await importQuestionsFromCsv({
    csvText: readyCsv,
    adminId: "dry-run",
    dryRun: true,
  });
  const errors = validation.issues.filter((i) => i.severity === "error");

  console.log("=== Scrimm English CSV Cleaning Summary ===");
  console.log(JSON.stringify(stats, null, 2));
  console.log(
    `Scrimm Importer Dry-Run: ${validation.validCount}/${validation.totalRows} valid questions, ${validation.passagesCount} passages, ${errors.length} errors`
  );
  if (errors.length > 0) {
    console.error("Importer errors:", errors.slice(0, 10));
    process.exit(1);
  }
}

void main();
