import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  computeQuestionHash,
  importDataDirectory,
  inspectDataDirectory,
} from "@/lib/data-importer";
import { ImportBatch } from "@/models/ImportBatch";
import { Passage } from "@/models/Passage";
import { Question } from "@/models/Question";

describe("Phase 1: Data Inspection & Schema Integrity", () => {
  it("inspects the mock /data directory with 245 clean JAMB questions", () => {
    const report = inspectDataDirectory();

    expect(report.totalFiles).toBe(5);
    expect(report.totalScanned).toBe(245);
    expect(report.validCount).toBe(245);
    expect(report.errorCount).toBe(0);
    expect(report.warningCount).toBe(0);
    expect(report.passages.length).toBe(2);

    expect(report.bySubject["English"].total).toBe(65);
    expect(report.bySubject["Mathematics"].total).toBe(45);
    expect(report.bySubject["Physics"].total).toBe(45);
    expect(report.bySubject["Chemistry"].total).toBe(45);
    expect(report.bySubject["Biology"].total).toBe(45);
  });

  it("flags missing answers, invalid answers, duplicates, broken images, and missing passages without inventing data", () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "jamb-inspect-"));
    const dataDir = path.join(tmpRoot, "data");
    const publicDir = path.join(tmpRoot, "public");
    fs.mkdirSync(dataDir, { recursive: true });
    fs.mkdirSync(publicDir, { recursive: true });

    const samplePayload = {
      subject: "Physics",
      year: 2023,
      questions: [
        {
          id: "ok-1",
          prompt: "What is the SI unit of force?",
          options: { A: "Joule", B: "Newton", C: "Watt", D: "Pascal" },
          correctOption: "b",
        },
        {
          id: "missing-ans",
          prompt: "What is the SI unit of power?",
          options: { A: "Joule", B: "Newton", C: "Watt", D: "Pascal" },
        },
        {
          id: "bad-ans",
          prompt: "What is the SI unit of energy?",
          options: { A: "Joule", B: "Newton", C: "Watt", D: "Pascal" },
          correctOption: "E",
        },
        {
          id: "dup-1",
          prompt: "What is the SI unit of   force?",
          options: { A: "Joule", B: "Newton", C: "Watt", D: "Pascal" },
          correctOption: "B",
        },
        {
          id: "broken-img",
          prompt: "Find the resultant force from the diagram.",
          imageUrl: "/images/questions/does-not-exist.svg",
          options: { A: "1 N", B: "2 N", C: "3 N", D: "4 N" },
          correctOption: "A",
        },
        {
          id: "missing-pass",
          prompt: "According to the passage, why?",
          passageKey: "missing-key",
          options: { A: "One", B: "Two", C: "Three", D: "Four" },
          correctOption: "C",
        },
      ],
    };

    fs.writeFileSync(
      path.join(dataDir, "bad.json"),
      JSON.stringify(samplePayload),
      "utf8"
    );

    try {
      const report = inspectDataDirectory(dataDir, publicDir);
      expect(report.totalScanned).toBe(6);
      expect(report.validCount).toBe(1);
      expect(report.validQuestions[0].correctOption).toBe("B");
      expect(report.issues.map((i) => i.code)).toEqual([
        "missing_answer",
        "invalid_answer",
        "duplicate_question",
        "broken_image",
        "missing_passage",
      ]);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it("enforces select:false on correctOption and explanation at the Mongoose schema level", () => {
    const correctOptionPath = Question.schema.path("correctOption") as unknown as {
      options: { select?: boolean; required?: boolean };
    };
    const explanationPath = Question.schema.path("explanation") as unknown as {
      options: { select?: boolean };
    };
    const sourceHashPath = Question.schema.path("sourceHash") as unknown as {
      options: { unique?: boolean };
    };

    expect(correctOptionPath.options.select).toBe(false);
    expect(correctOptionPath.options.required).toBe(true);
    expect(explanationPath.options.select).toBe(false);
    expect(sourceHashPath.options.unique).toBe(true);
  });

  it("computes deterministic sourceHash and performs idempotent upserts across repeated runs", async () => {
    const h1 = computeQuestionHash({
      subject: "English",
      year: 2023,
      prompt: "Choose the correct option.",
      options: { A: "one", B: "two", C: "three", D: "four" },
    });
    const h2 = computeQuestionHash({
      subject: "english",
      year: 2023,
      prompt: "Choose  the   correct option.",
      options: { A: "one", B: "two", C: "three", D: "four" },
    });
    expect(h1).toBe(h2);

    // Dry-run executes full scan with zero DB writes
    const drySummary = await importDataDirectory({ dryRun: true });
    expect(drySummary.dryRun).toBe(true);
    expect(drySummary.validCount).toBe(245);
    expect(drySummary.inserted).toBe(0);

    // Verify repeatable upsert logic using mocked Mongoose model calls
    const storedPassages = new Map<string, { _id: string }>();
    const storedQuestions = new Map<string, Record<string, unknown>>();

    const passageSpy = vi
      .spyOn(Passage, "findOneAndUpdate")
      .mockImplementation(
        (async (filter: unknown) => {
          const key = String((filter as { sourceKey: string }).sourceKey);
          if (!storedPassages.has(key)) {
            storedPassages.set(key, {
              _id: `passage-${storedPassages.size + 1}`,
            });
          }
          return storedPassages.get(key);
        }) as never
      );

    const findSpy = vi.spyOn(Question, "find").mockImplementation(() => {
      return {
        select: async () => [...storedQuestions.values()],
      } as never;
    });

    const createQuestionSpy = vi
      .spyOn(Question, "create")
      .mockImplementation(async (doc: unknown) => {
        const record = doc as Record<string, unknown>;
        storedQuestions.set(String(record.sourceHash), {
          ...record,
          save: async () => undefined,
        });
        return record as never;
      });

    const batchSpy = vi
      .spyOn(ImportBatch, "create")
      .mockResolvedValue({} as never);

    try {
      const run1 = await importDataDirectory({ skipConnect: true });
      expect(run1.inserted).toBe(245);
      expect(run1.updated).toBe(0);
      expect(run1.unchanged).toBe(0);
      expect(run1.passagesUpserted).toBe(2);

      const run2 = await importDataDirectory({ skipConnect: true });
      expect(run2.inserted).toBe(0);
      expect(run2.updated).toBe(0);
      expect(run2.unchanged).toBe(245);
      expect(run2.passagesUpserted).toBe(2);
    } finally {
      passageSpy.mockRestore();
      findSpy.mockRestore();
      createQuestionSpy.mockRestore();
      batchSpy.mockRestore();
    }
  });
});
