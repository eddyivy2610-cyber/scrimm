import fs from "node:fs";
import path from "node:path";
import { inspectDataDirectory } from "@/lib/data-importer";
import { connectDB } from "@/lib/db";
import { appendAuditLog } from "@/lib/exam-store";
import { OPTION_KEYS, Question, type OptionKey } from "@/models/Question";

export interface AdminQuestionItem {
  sourceHash: string;
  sourceId?: string;
  subject: string;
  year: number;
  topic: string;
  questionType: "objective" | "comprehension" | "cloze";
  instruction: string;
  prompt: string;
  imageUrl: string | null;
  options: Record<OptionKey, string>;
  correctOption: OptionKey;
  explanation: string;
  isActive: boolean;
  aiFlagged: boolean;
  aiFlagReason: string;
  aiSuggestedOption: OptionKey | null;
}

interface DevQuestionOverride {
  prompt?: string;
  instruction?: string;
  topic?: string;
  options?: Record<OptionKey, string>;
  correctOption?: OptionKey;
  explanation?: string;
  isActive?: boolean;
  aiFlagged?: boolean;
}

function isDbConfigured(): boolean {
  return Boolean(process.env.MONGODB_URI && process.env.MONGODB_URI.trim());
}

function getDevOverridesPath(): string {
  const override = process.env.SCRIMM_DEV_QUESTION_OVERRIDES_FILE?.trim();
  if (override) return override;
  return path.join(
    /*turbopackIgnore: true*/ process.cwd(),
    ".next",
    "dev-question-overrides.json"
  );
}

function readDevOverrides(): Record<string, DevQuestionOverride> {
  const filePath = getDevOverridesPath();
  if (!fs.existsSync(/*turbopackIgnore: true*/ filePath)) return {};
  try {
    return JSON.parse(
      fs.readFileSync(/*turbopackIgnore: true*/ filePath, "utf8")
    ) as Record<string, DevQuestionOverride>;
  } catch {
    return {};
  }
}

function writeDevOverrides(data: Record<string, DevQuestionOverride>): void {
  const filePath = getDevOverridesPath();
  const dir = path.dirname(filePath);
  if (!fs.existsSync(/*turbopackIgnore: true*/ dir)) {
    fs.mkdirSync(/*turbopackIgnore: true*/ dir, { recursive: true });
  }
  fs.writeFileSync(
    /*turbopackIgnore: true*/ filePath,
    JSON.stringify(data, null, 2),
    "utf8"
  );
}

export async function listQuestionsForAdmin(filters?: {
  subject?: string;
  year?: number | "all";
  status?: "all" | "active" | "disabled" | "flagged";
  search?: string;
  limit?: number;
}): Promise<{
  questions: AdminQuestionItem[];
  total: number;
  subjects: string[];
  years: number[];
}> {
  const max = filters?.limit ?? 80;
  const searchLower = filters?.search?.trim().toLowerCase() ?? "";

  if (isDbConfigured()) {
    await connectDB();
    const query: Record<string, unknown> = {};
    if (filters?.subject && filters.subject !== "all") {
      query.subject = filters.subject;
    }
    if (filters?.year && filters.year !== "all") {
      query.year = filters.year;
    }
    if (filters?.status === "active") query.isActive = true;
    if (filters?.status === "disabled") query.isActive = false;
    if (filters?.status === "flagged") query.aiFlagged = true;
    if (searchLower) {
      query.$or = [
        { prompt: { $regex: searchLower, $options: "i" } },
        { topic: { $regex: searchLower, $options: "i" } },
      ];
    }

    const [docs, total, subjects, years] = await Promise.all([
      Question.find(query)
        .select("+correctOption +explanation")
        .sort({ subject: 1, year: -1, createdAt: 1 })
        .limit(max)
        .lean(),
      Question.countDocuments(query),
      Question.distinct("subject"),
      Question.distinct("year"),
    ]);

    return {
      questions: docs.map((d) => ({
        sourceHash: d.sourceHash,
        sourceId: d.sourceId ?? undefined,
        subject: d.subject,
        year: d.year,
        topic: d.topic ?? "",
        questionType: d.questionType as "objective" | "comprehension" | "cloze",
        instruction: d.instruction ?? "",
        prompt: d.prompt,
        imageUrl: d.imageUrl ?? null,
        options: d.options as Record<OptionKey, string>,
        correctOption: d.correctOption as OptionKey,
        explanation: d.explanation ?? "",
        isActive: Boolean(d.isActive),
        aiFlagged: Boolean(d.aiFlagged),
        aiFlagReason: d.aiFlagReason ?? "",
        aiSuggestedOption: (d.aiSuggestedOption as OptionKey | null) ?? null,
      })),
      total,
      subjects: (subjects as string[]).sort(),
      years: (years as number[]).sort((a, b) => b - a),
    };
  }

  // Dev preview fallback from /data + local overrides
  const report = inspectDataDirectory();
  const overrides = readDevOverrides();

  const all: AdminQuestionItem[] = report.validQuestions.map((q) => {
    const ov = overrides[q.sourceHash] ?? {};
    return {
      sourceHash: q.sourceHash,
      sourceId: q.sourceId,
      subject: q.subject,
      year: q.year,
      topic: ov.topic ?? q.topic ?? "",
      questionType: q.questionType,
      instruction: ov.instruction ?? q.instruction ?? "",
      prompt: ov.prompt ?? q.prompt,
      imageUrl: q.imageUrl,
      options: ov.options ?? q.options,
      correctOption: ov.correctOption ?? q.correctOption,
      explanation: ov.explanation ?? q.explanation ?? "",
      isActive: ov.isActive ?? true,
      aiFlagged: ov.aiFlagged ?? false,
      aiFlagReason: "",
      aiSuggestedOption: null,
    };
  });

  const subjects = [...new Set(all.map((q) => q.subject))].sort();
  const years = [...new Set(all.map((q) => q.year))].sort((a, b) => b - a);

  const filtered = all.filter((q) => {
    if (filters?.subject && filters.subject !== "all" && q.subject !== filters.subject) {
      return false;
    }
    if (filters?.year && filters.year !== "all" && q.year !== filters.year) {
      return false;
    }
    if (filters?.status === "active" && !q.isActive) return false;
    if (filters?.status === "disabled" && q.isActive) return false;
    if (filters?.status === "flagged" && !q.aiFlagged) return false;
    if (
      searchLower &&
      !q.prompt.toLowerCase().includes(searchLower) &&
      !q.topic.toLowerCase().includes(searchLower)
    ) {
      return false;
    }
    return true;
  });

  return {
    questions: filtered.slice(0, max),
    total: filtered.length,
    subjects,
    years,
  };
}

export async function updateQuestionForAdmin(input: {
  sourceHash: string;
  adminId: string;
  reason?: string;
  patch: {
    prompt?: string;
    instruction?: string;
    topic?: string;
    options?: Partial<Record<OptionKey, string>>;
    correctOption?: OptionKey;
    explanation?: string;
    isActive?: boolean;
  };
}): Promise<AdminQuestionItem | null> {
  const { patch } = input;
  if (
    patch.correctOption !== undefined &&
    !OPTION_KEYS.includes(patch.correctOption)
  ) {
    throw new Error("correctOption must be A, B, C, or D.");
  }

  if (isDbConfigured()) {
    await connectDB();
    const existing = await Question.findOne({ sourceHash: input.sourceHash })
      .select("+correctOption +explanation")
      .lean();
    if (!existing) return null;

    const nextOptions: Record<OptionKey, string> = {
      A: patch.options?.A?.trim() || existing.options.A,
      B: patch.options?.B?.trim() || existing.options.B,
      C: patch.options?.C?.trim() || existing.options.C,
      D: patch.options?.D?.trim() || existing.options.D,
    };

    const $set: Record<string, unknown> = {
      options: nextOptions,
    };
    if (patch.prompt !== undefined) $set.prompt = patch.prompt.trim();
    if (patch.instruction !== undefined) $set.instruction = patch.instruction.trim();
    if (patch.topic !== undefined) $set.topic = patch.topic.trim();
    if (patch.correctOption !== undefined) $set.correctOption = patch.correctOption;
    if (patch.explanation !== undefined) $set.explanation = patch.explanation.trim();
    if (patch.isActive !== undefined) $set.isActive = Boolean(patch.isActive);

    const updated = await Question.findOneAndUpdate(
      { sourceHash: input.sourceHash },
      { $set },
      { returnDocument: "after" }
    )
      .select("+correctOption +explanation")
      .lean();
    if (!updated) return null;

    await appendAuditLog({
      adminId: input.adminId,
      action:
        patch.isActive !== undefined && Object.keys(patch).length === 1
          ? patch.isActive
            ? "ENABLE_QUESTION"
            : "DISABLE_QUESTION"
          : "EDIT_QUESTION",
      targetType: "Question",
      targetId: input.sourceHash,
      reason: input.reason?.trim() || "Admin question update",
      before: {
        isActive: existing.isActive,
        correctOption: existing.correctOption,
      },
      after: {
        isActive: updated.isActive,
        correctOption: updated.correctOption,
      },
    });

    return {
      sourceHash: updated.sourceHash,
      sourceId: updated.sourceId ?? undefined,
      subject: updated.subject,
      year: updated.year,
      topic: updated.topic ?? "",
      questionType: updated.questionType as "objective" | "comprehension" | "cloze",
      instruction: updated.instruction ?? "",
      prompt: updated.prompt,
      imageUrl: updated.imageUrl ?? null,
      options: updated.options as Record<OptionKey, string>,
      correctOption: updated.correctOption as OptionKey,
      explanation: updated.explanation ?? "",
      isActive: Boolean(updated.isActive),
      aiFlagged: Boolean(updated.aiFlagged),
      aiFlagReason: updated.aiFlagReason ?? "",
      aiSuggestedOption: (updated.aiSuggestedOption as OptionKey | null) ?? null,
    };
  }

  // Dev fallback
  const report = inspectDataDirectory();
  const base = report.validQuestions.find(
    (q) => q.sourceHash === input.sourceHash
  );
  if (!base) return null;

  const overrides = readDevOverrides();
  const prev = overrides[input.sourceHash] ?? {};
  const nextOptions: Record<OptionKey, string> = {
    A: patch.options?.A?.trim() || prev.options?.A || base.options.A,
    B: patch.options?.B?.trim() || prev.options?.B || base.options.B,
    C: patch.options?.C?.trim() || prev.options?.C || base.options.C,
    D: patch.options?.D?.trim() || prev.options?.D || base.options.D,
  };

  const next: DevQuestionOverride = {
    ...prev,
    options: nextOptions,
    ...(patch.prompt !== undefined ? { prompt: patch.prompt.trim() } : {}),
    ...(patch.instruction !== undefined
      ? { instruction: patch.instruction.trim() }
      : {}),
    ...(patch.topic !== undefined ? { topic: patch.topic.trim() } : {}),
    ...(patch.correctOption !== undefined
      ? { correctOption: patch.correctOption }
      : {}),
    ...(patch.explanation !== undefined
      ? { explanation: patch.explanation.trim() }
      : {}),
    ...(patch.isActive !== undefined ? { isActive: Boolean(patch.isActive) } : {}),
  };

  overrides[input.sourceHash] = next;
  writeDevOverrides(overrides);

  await appendAuditLog({
    adminId: input.adminId,
    action:
      patch.isActive !== undefined && Object.keys(patch).length === 1
        ? patch.isActive
          ? "ENABLE_QUESTION"
          : "DISABLE_QUESTION"
        : "EDIT_QUESTION",
    targetType: "Question",
    targetId: input.sourceHash,
    reason: input.reason?.trim() || "Admin question update",
    before: {
      isActive: prev.isActive ?? true,
      correctOption: prev.correctOption ?? base.correctOption,
    },
    after: {
      isActive: next.isActive ?? true,
      correctOption: next.correctOption ?? base.correctOption,
    },
  });

  return {
    sourceHash: base.sourceHash,
    sourceId: base.sourceId,
    subject: base.subject,
    year: base.year,
    topic: next.topic ?? base.topic ?? "",
    questionType: base.questionType,
    instruction: next.instruction ?? base.instruction ?? "",
    prompt: next.prompt ?? base.prompt,
    imageUrl: base.imageUrl,
    options: nextOptions,
    correctOption: next.correctOption ?? base.correctOption,
    explanation: next.explanation ?? base.explanation ?? "",
    isActive: next.isActive ?? true,
    aiFlagged: next.aiFlagged ?? false,
    aiFlagReason: "",
    aiSuggestedOption: null,
  };
}
