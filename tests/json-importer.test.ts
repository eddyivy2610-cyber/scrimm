import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readLocalImportedQuestions } from "../src/lib/csv-importer";
import {
  importQuestionsFromJson,
  parseFlexibleJsonInput,
} from "../src/lib/json-importer";

describe("JSON / JSONL Question Bank Importer", () => {
  let tempDir = "";
  const prevBankFile = process.env.SCRIMM_LOCAL_IMPORTED_BANK_FILE;
  const prevExamFile = process.env.SCRIMM_EXAM_STORE_FILE;
  const prevMongo = process.env.MONGODB_URI;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "scrimm-json-import-"));
    process.env.SCRIMM_LOCAL_IMPORTED_BANK_FILE = path.join(
      tempDir,
      "imported.json"
    );
    process.env.SCRIMM_EXAM_STORE_FILE = path.join(tempDir, "exams.json");
    delete process.env.MONGODB_URI;
  });

  afterEach(() => {
    if (prevBankFile === undefined)
      delete process.env.SCRIMM_LOCAL_IMPORTED_BANK_FILE;
    else process.env.SCRIMM_LOCAL_IMPORTED_BANK_FILE = prevBankFile;
    if (prevExamFile === undefined) delete process.env.SCRIMM_EXAM_STORE_FILE;
    else process.env.SCRIMM_EXAM_STORE_FILE = prevExamFile;
    if (prevMongo === undefined) delete process.env.MONGODB_URI;
    else process.env.MONGODB_URI = prevMongo;
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it("parses concatenated JSON objects / JSONL and separates passages from questions", () => {
    const sample = `
      {"_id":"2018-A","year":2018,"label":"PASSAGE A","type":"comprehension","text":"Returning home after a decade...","parseStatus":"ok"}
      {"_id":"2018-3","year":2018,"number":3,"passageId":"2018-A","stem":"\\"...rock the boat\\" What figure of speech?","targetSpan":"rock the boat","options":{"A":"Simile","B":"Metaphor","C":"Personification","D":"Hyperbole"},"answer":"B","topic":"comprehension","parseStatus":"ok"}
    `;
    const parsed = parseFlexibleJsonInput(sample);
    expect(parsed.passages).toHaveLength(1);
    expect(parsed.questions).toHaveLength(1);
    expect(parsed.passages[0]._id).toBe("2018-A");
    expect(parsed.questions[0]._id).toBe("2018-3");
  });

  it("validates, filters meta/novel/failed/missing-passage items, formats targetSpan, and imports idempotently", async () => {
    const bundle = JSON.stringify({
      subject: "English",
      passages: [
        {
          _id: "2018-A",
          year: 2018,
          label: "PASSAGE A",
          text: "Returning home after a decade and half abroad...",
          parseStatus: "ok",
        },
      ],
      questions: [
        // 1. Valid comprehension with targetSpan
        {
          _id: "2018-3",
          year: 2018,
          number: 3,
          passageId: "2018-A",
          instruction: "Read the passage.",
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
          parseStatus: "ok",
        },
        // 2. Meta "Paper Type" question (auto-skipped)
        {
          _id: "2010-1",
          year: 2010,
          number: 1,
          stem: "Which Use of English Paper Type is given to you?",
          options: { A: "Type A", B: "Type B", C: "Type C", D: "Type D" },
          answer: "A",
          topic: "meta",
          subtopic: "paper_type",
          parseStatus: "ok",
        },
        // 3. Novel question (skipped by default)
        {
          _id: "2013-21",
          year: 2013,
          number: 21,
          novel: { title: "The Potter's Wheel", author: "Chukwuemeka Ike" },
          stem: "In their preparation for the masquerade...",
          options: { A: "A1", B: "B1", C: "C1", D: "D1" },
          answer: "B",
          topic: "novel",
          parseStatus: "ok",
        },
        // 4. Failed parse (skipped)
        {
          _id: "2015-71",
          year: 2015,
          number: 71,
          stem: "",
          options: { A: "a", B: "b", C: "c", D: "d" },
          answer: null,
          parseStatus: "failed",
        },
        // 5. Missing passage (skipped with error issue)
        {
          _id: "2016-6",
          year: 2016,
          number: 6,
          passageId: "2016-MISSING",
          stem: "According to the passage...",
          options: { A: "a", B: "b", C: "c", D: "d" },
          answer: "A",
          topic: "comprehension",
          parseStatus: "ok",
        },
      ],
    });

    const dry = await importQuestionsFromJson({
      jsonText: bundle,
      adminId: "admin-1",
      dryRun: true,
    });
    expect(dry.validCount).toBe(1);
    expect(dry.skipped.meta).toBe(1);
    expect(dry.skipped.novel).toBe(1);
    expect(dry.skipped.failedParse).toBe(1);
    expect(dry.skipped.missingPassage).toBe(1);
    expect(readLocalImportedQuestions()).toHaveLength(0);

    const commit1 = await importQuestionsFromJson({
      jsonText: bundle,
      adminId: "admin-1",
      dryRun: false,
    });
    expect(commit1.inserted).toBe(1);
    expect(commit1.updated).toBe(0);
    const saved = readLocalImportedQuestions();
    expect(saved).toHaveLength(1);
    expect(saved[0].prompt).toContain("*rock the boat*");
    expect(saved[0].passageBody).toContain("Returning home");

    // Re-running is idempotent
    const commit2 = await importQuestionsFromJson({
      jsonText: bundle,
      adminId: "admin-1",
      dryRun: false,
    });
    expect(commit2.inserted).toBe(0);
    expect(commit2.updated).toBe(1);
  });
});
