import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { connectDB } from "@/lib/db";
import {
  canReviewAttempt,
  getAttemptById,
  getHiddenRankedQuestionHashes,
} from "@/lib/exam-store";
import {
  getQuestionsByHashes,
  type ServerGradedQuestion,
} from "@/lib/question-bank";
import { AiExplanation } from "@/models/AiExplanation";
import { OPTION_KEYS, Question, type OptionKey } from "@/models/Question";
import { QuestionFlag, type FlagStatus } from "@/models/QuestionFlag";

export interface CachedAiExplanation {
  sourceHash: string;
  aiModel: string;
  explanation: string;
  storedOption: OptionKey;
  aiSuggestedOption: OptionKey | null;
  disagreesWithStored: boolean;
  createdAt: string;
}

export interface StoredQuestionFlag {
  id: string;
  sourceHash: string;
  subject: string;
  year: number;
  storedOption: OptionKey;
  aiSuggestedOption: OptionKey;
  aiModel: string;
  aiExcerpt: string;
  status: FlagStatus;
  resolvedBy: string | null;
  resolutionNote: string;
  resolvedAt: string | null;
  createdAt: string;
}

interface DevAiStore {
  explanations: CachedAiExplanation[];
  flags: StoredQuestionFlag[];
}

export class AiExplainError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 400, code = "AI_ERROR") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function isDbConfigured(): boolean {
  return Boolean(process.env.MONGODB_URI && process.env.MONGODB_URI.trim());
}

function getDevAiStorePath(): string {
  const override = process.env.SCRIMM_DEV_AI_STORE_FILE?.trim();
  if (override) return override;
  return path.join(/*turbopackIgnore: true*/ process.cwd(), ".next", "dev-ai.json");
}

function readDevAiStore(): DevAiStore {
  const filePath = getDevAiStorePath();
  if (!fs.existsSync(/*turbopackIgnore: true*/ filePath)) {
    return { explanations: [], flags: [] };
  }
  try {
    const parsed = JSON.parse(
      fs.readFileSync(/*turbopackIgnore: true*/ filePath, "utf8")
    ) as Partial<DevAiStore>;
    return {
      explanations: Array.isArray(parsed.explanations) ? parsed.explanations : [],
      flags: Array.isArray(parsed.flags) ? parsed.flags : [],
    };
  } catch {
    return { explanations: [], flags: [] };
  }
}

function writeDevAiStore(store: DevAiStore): void {
  const filePath = getDevAiStorePath();
  const dir = path.dirname(filePath);
  if (!fs.existsSync(/*turbopackIgnore: true*/ dir)) {
    fs.mkdirSync(/*turbopackIgnore: true*/ dir, { recursive: true });
  }
  fs.writeFileSync(
    /*turbopackIgnore: true*/ filePath,
    JSON.stringify(store, null, 2),
    "utf8"
  );
}

export interface AiProviderConfig {
  apiKey: string | null;
  model: string;
  provider: "gemini" | "openai" | "local-preview";
  baseUrl: string | null;
}

export function isStemReasoningSubject(subject: string): boolean {
  const s = subject.trim().toLowerCase();
  return s.includes("math") || s.includes("physic") || s.includes("chem");
}

/**
 * Builds the ordered list of configured live AI providers for automatic failover:
 * Custom (AI_API_KEY+AI_API_BASE_URL) -> Gemini -> Groq -> OpenRouter -> OpenAI.
 * For STEM subjects (Maths, Physics, Chemistry), prioritizes stronger reasoning
 * models first with fast fallbacks right behind them in the chain.
 * API keys are NEVER exposed to the browser.
 */
export function resolveAiProviderChain(options?: {
  preferStrongerModel?: boolean;
}): AiProviderConfig[] {
  const chain: AiProviderConfig[] = [];
  const preferStrong = Boolean(options?.preferStrongerModel);
  const envModel = process.env.AI_MODEL?.trim() || "";
  const customKey = process.env.AI_API_KEY?.trim() || "";
  const customBaseUrl = process.env.AI_API_BASE_URL?.trim() || "";
  const geminiKey = process.env.GEMINI_API_KEY?.trim() || "";
  const groqKey = process.env.GROQ_API_KEY?.trim() || "";
  const openRouterKey = process.env.OPENROUTER_API_KEY?.trim() || "";
  const openAiKey = process.env.OPENAI_API_KEY?.trim() || "";

  if (customKey && customBaseUrl) {
    chain.push({
      apiKey: customKey,
      model: envModel || (preferStrong ? "gpt-4o" : "gpt-4o-mini"),
      provider: "openai",
      baseUrl: customBaseUrl,
    });
  }

  const resolvedGeminiKey =
    geminiKey ||
    (customKey && !customBaseUrl && envModel.toLowerCase().startsWith("gemini")
      ? customKey
      : "");
  if (resolvedGeminiKey) {
    const geminiFlashModel =
      process.env.GEMINI_MODEL?.trim() ||
      (envModel.toLowerCase().startsWith("gemini")
        ? envModel
        : "gemini-2.5-flash");
    const geminiStrongModel =
      process.env.GEMINI_STEM_MODEL?.trim() || "gemini-2.5-pro";

    if (preferStrong && geminiStrongModel !== geminiFlashModel) {
      chain.push({
        apiKey: resolvedGeminiKey,
        model: geminiStrongModel,
        provider: "gemini",
        baseUrl: null,
      });
    }
    chain.push({
      apiKey: resolvedGeminiKey,
      model: geminiFlashModel,
      provider: "gemini",
      baseUrl: null,
    });
  }

  if (groqKey) {
    chain.push({
      apiKey: groqKey,
      model:
        (preferStrong ? process.env.GROQ_STEM_MODEL?.trim() : "") ||
        process.env.GROQ_MODEL?.trim() ||
        "llama-3.3-70b-versatile",
      provider: "openai",
      baseUrl: "https://api.groq.com/openai/v1",
    });
  }

  if (openRouterKey) {
    chain.push({
      apiKey: openRouterKey,
      model:
        (preferStrong ? process.env.OPENROUTER_STEM_MODEL?.trim() : "") ||
        process.env.OPENROUTER_MODEL?.trim() ||
        "meta-llama/llama-3.3-70b-instruct:free",
      provider: "openai",
      baseUrl: "https://openrouter.ai/api/v1",
    });
  }

  const resolvedOpenAiKey =
    openAiKey ||
    (customKey && !customBaseUrl && !envModel.toLowerCase().startsWith("gemini")
      ? customKey
      : "");
  if (resolvedOpenAiKey) {
    const openAiBaseModel =
      process.env.OPENAI_MODEL?.trim() ||
      (envModel && !envModel.toLowerCase().startsWith("gemini")
        ? envModel
        : "gpt-4o-mini");
    const openAiStrongModel =
      process.env.OPENAI_STEM_MODEL?.trim() || "gpt-4o";

    if (preferStrong && openAiStrongModel !== openAiBaseModel) {
      chain.push({
        apiKey: resolvedOpenAiKey,
        model: openAiStrongModel,
        provider: "openai",
        baseUrl: "https://api.openai.com/v1",
      });
    }
    chain.push({
      apiKey: resolvedOpenAiKey,
      model: openAiBaseModel,
      provider: "openai",
      baseUrl: "https://api.openai.com/v1",
    });
  }

  return chain;
}

/**
 * Resolves the primary server-side AI configuration from environment variables.
 * API keys are NEVER exposed to the browser; model name is controlled via AI_MODEL.
 */
export function resolveAiConfig(): AiProviderConfig {
  const chain = resolveAiProviderChain();
  if (chain.length > 0) {
    return chain[0];
  }

  const envModel = process.env.AI_MODEL?.trim();
  return {
    apiKey: null,
    model: envModel || "local-preview",
    provider: "local-preview",
    baseUrl: null,
  };
}

/**
 * Parses and removes the trailing `FINAL_OPTION: X` tag from an AI explanation.
 */
export function parseAiSuggestedOption(rawText: string): {
  cleanText: string;
  suggestedOption: OptionKey | null;
} {
  const match = rawText.match(/FINAL_OPTION\s*:\s*([A-D])\b/i);
  const candidate = match ? (match[1].toUpperCase() as OptionKey) : null;
  const suggestedOption =
    candidate && OPTION_KEYS.includes(candidate) ? candidate : null;

  const cleanText = rawText
    .replace(/\n?\s*FINAL_OPTION\s*:\s*[A-D]\b.*$/im, "")
    .trim();

  return { cleanText, suggestedOption };
}

export function isAiExplainSupportedSubject(subject: string): boolean {
  return subject.trim().toLowerCase().includes("math");
}

/**
 * Enforces that AI explanations are NEVER available during active mocks,
 * active/open ranked exams, for questions reserved in upcoming ranked exams,
 * or for non-Mathematics subjects.
 */
export async function verifyExplainAccess(input: {
  userId: string;
  sourceHash: string;
  context: "practice" | "review" | "mock";
  attemptId?: string | null;
}): Promise<ServerGradedQuestion> {
  if (input.context === "mock") {
    throw new AiExplainError(
      "AI explanations are disabled during live mock and ranked examinations.",
      403,
      "AI_DISABLED_IN_MOCK"
    );
  }

  if (input.attemptId) {
    const attempt = await getAttemptById(input.attemptId);
    if (!attempt || attempt.userId !== input.userId) {
      throw new AiExplainError("Attempt not found.", 404, "ATTEMPT_NOT_FOUND");
    }
    if (attempt.status === "in_progress") {
      throw new AiExplainError(
        "AI explanations are disabled while an examination is in progress.",
        403,
        "AI_DISABLED_IN_PROGRESS"
      );
    }
    const reviewAllowed = await canReviewAttempt(attempt);
    if (!reviewAllowed) {
      throw new AiExplainError(
        "AI explanations for this ranked examination will unlock after the examination closes.",
        403,
        "AI_REVIEW_LOCKED"
      );
    }
    if (!attempt.questionHashes.includes(input.sourceHash)) {
      throw new AiExplainError(
        "Question does not belong to this attempt.",
        403,
        "QUESTION_NOT_IN_ATTEMPT"
      );
    }
  } else {
    // Practice mode: block questions reserved for scheduled/open ranked exams
    const hidden = await getHiddenRankedQuestionHashes();
    if (hidden.has(input.sourceHash)) {
      throw new AiExplainError(
        "This question is reserved for an active ranked examination.",
        403,
        "QUESTION_RESERVED"
      );
    }
  }

  const questions = (await getQuestionsByHashes(
    [input.sourceHash],
    true
  )) as ServerGradedQuestion[];

  if (questions.length === 0) {
    throw new AiExplainError("Question not found.", 404, "QUESTION_NOT_FOUND");
  }

  if (!isAiExplainSupportedSubject(questions[0].subject)) {
    throw new AiExplainError(
      "AI explanations are currently available for Mathematics questions only.",
      403,
      "AI_SUBJECT_UNSUPPORTED"
    );
  }

  return questions[0];
}

export async function getCachedExplanation(
  sourceHash: string,
  aiModel: string
): Promise<CachedAiExplanation | null> {
  if (isDbConfigured()) {
    await connectDB();
    const doc = await AiExplanation.findOne({ sourceHash, aiModel }).lean();
    if (!doc) return null;
    return {
      sourceHash: doc.sourceHash,
      aiModel: doc.aiModel,
      explanation: doc.explanation,
      storedOption: doc.storedOption as OptionKey,
      aiSuggestedOption: (doc.aiSuggestedOption as OptionKey | null) ?? null,
      disagreesWithStored: Boolean(doc.disagreesWithStored),
      createdAt:
        doc.createdAt instanceof Date
          ? doc.createdAt.toISOString()
          : new Date().toISOString(),
    };
  }

  const store = readDevAiStore();
  return (
    store.explanations.find(
      (e) => e.sourceHash === sourceHash && e.aiModel === aiModel
    ) ?? null
  );
}

export async function saveCachedExplanation(
  entry: Omit<CachedAiExplanation, "createdAt">
): Promise<CachedAiExplanation> {
  const nowIso = new Date().toISOString();

  if (isDbConfigured()) {
    await connectDB();
    await AiExplanation.findOneAndUpdate(
      { sourceHash: entry.sourceHash, aiModel: entry.aiModel },
      { $set: entry },
      { upsert: true, returnDocument: "after" }
    ).lean();
    return { ...entry, createdAt: nowIso };
  }

  const store = readDevAiStore();
  const idx = store.explanations.findIndex(
    (e) => e.sourceHash === entry.sourceHash && e.aiModel === entry.aiModel
  );
  const full: CachedAiExplanation = { ...entry, createdAt: nowIso };
  if (idx >= 0) {
    store.explanations[idx] = full;
  } else {
    store.explanations.push(full);
  }
  writeDevAiStore(store);
  return full;
}

/**
 * Flags a question for admin review when the AI's independent answer disagrees
 * with the stored answer key. Never modifies the stored `correctOption`.
 */
export async function flagAiDisagreementIfNeeded(input: {
  question: ServerGradedQuestion;
  aiSuggestedOption: OptionKey | null;
  aiModel: string;
  explanationText: string;
}): Promise<StoredQuestionFlag | null> {
  if (
    !input.aiSuggestedOption ||
    input.aiSuggestedOption === input.question.correctOption
  ) {
    return null;
  }

  const excerpt = input.explanationText.slice(0, 600);
  const reason = `AI (${input.aiModel}) suggested option ${input.aiSuggestedOption}, disagreeing with stored answer ${input.question.correctOption}.`;

  if (isDbConfigured()) {
    await connectDB();
    await Question.updateOne(
      { sourceHash: input.question.sourceHash },
      {
        $set: {
          aiFlagged: true,
          aiFlagReason: reason,
          aiSuggestedOption: input.aiSuggestedOption,
        },
      }
    );

    const existingOpen = await QuestionFlag.findOne({
      sourceHash: input.question.sourceHash,
      status: "open",
    }).lean();

    if (existingOpen) {
      return {
        id: String(existingOpen._id),
        sourceHash: existingOpen.sourceHash,
        subject: existingOpen.subject,
        year: existingOpen.year,
        storedOption: existingOpen.storedOption as OptionKey,
        aiSuggestedOption: existingOpen.aiSuggestedOption as OptionKey,
        aiModel: existingOpen.aiModel,
        aiExcerpt: existingOpen.aiExcerpt,
        status: existingOpen.status as FlagStatus,
        resolvedBy: existingOpen.resolvedBy ?? null,
        resolutionNote: existingOpen.resolutionNote ?? "",
        resolvedAt: existingOpen.resolvedAt
          ? new Date(existingOpen.resolvedAt).toISOString()
          : null,
        createdAt: existingOpen.createdAt
          ? new Date(existingOpen.createdAt).toISOString()
          : new Date().toISOString(),
      };
    }

    const created = await QuestionFlag.create({
      sourceHash: input.question.sourceHash,
      subject: input.question.subject,
      year: input.question.year,
      storedOption: input.question.correctOption,
      aiSuggestedOption: input.aiSuggestedOption,
      aiModel: input.aiModel,
      aiExcerpt: excerpt,
      status: "open",
    });

    return {
      id: String(created._id),
      sourceHash: created.sourceHash,
      subject: created.subject,
      year: created.year,
      storedOption: created.storedOption as OptionKey,
      aiSuggestedOption: created.aiSuggestedOption as OptionKey,
      aiModel: created.aiModel,
      aiExcerpt: created.aiExcerpt,
      status: created.status as FlagStatus,
      resolvedBy: null,
      resolutionNote: "",
      resolvedAt: null,
      createdAt: created.createdAt.toISOString(),
    };
  }

  const store = readDevAiStore();
  const existing = store.flags.find(
    (f) => f.sourceHash === input.question.sourceHash && f.status === "open"
  );
  if (existing) return existing;

  const flag: StoredQuestionFlag = {
    id: crypto.randomUUID(),
    sourceHash: input.question.sourceHash,
    subject: input.question.subject,
    year: input.question.year,
    storedOption: input.question.correctOption,
    aiSuggestedOption: input.aiSuggestedOption,
    aiModel: input.aiModel,
    aiExcerpt: excerpt,
    status: "open",
    resolvedBy: null,
    resolutionNote: "",
    resolvedAt: null,
    createdAt: new Date().toISOString(),
  };
  store.flags.push(flag);
  writeDevAiStore(store);
  return flag;
}

export async function listQuestionFlags(
  status?: FlagStatus
): Promise<StoredQuestionFlag[]> {
  if (isDbConfigured()) {
    await connectDB();
    const query = status ? { status } : {};
    const docs = await QuestionFlag.find(query)
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();
    return docs.map((d) => ({
      id: String(d._id),
      sourceHash: d.sourceHash,
      subject: d.subject,
      year: d.year,
      storedOption: d.storedOption as OptionKey,
      aiSuggestedOption: d.aiSuggestedOption as OptionKey,
      aiModel: d.aiModel,
      aiExcerpt: d.aiExcerpt,
      status: d.status as FlagStatus,
      resolvedBy: d.resolvedBy ?? null,
      resolutionNote: d.resolutionNote ?? "",
      resolvedAt: d.resolvedAt ? new Date(d.resolvedAt).toISOString() : null,
      createdAt: d.createdAt
        ? new Date(d.createdAt).toISOString()
        : new Date().toISOString(),
    }));
  }

  const store = readDevAiStore();
  return store.flags
    .filter((f) => (!status ? true : f.status === status))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/**
 * Resolves or dismisses an AI disagreement flag in Scrimm Admin.
 */
export async function resolveQuestionFlag(input: {
  flagId: string;
  adminId: string;
  status: "resolved" | "dismissed";
  resolutionNote: string;
}): Promise<StoredQuestionFlag | null> {
  const now = new Date();
  const note = input.resolutionNote.trim();

  if (isDbConfigured()) {
    await connectDB();
    const doc = await QuestionFlag.findByIdAndUpdate(
      input.flagId,
      {
        $set: {
          status: input.status,
          resolvedBy: input.adminId,
          resolutionNote: note,
          resolvedAt: now,
        },
      },
      { returnDocument: "after" }
    ).lean();
    if (!doc) return null;

    await Question.updateOne(
      { sourceHash: doc.sourceHash },
      { $set: { aiFlagged: false } }
    );

    return {
      id: String(doc._id),
      sourceHash: doc.sourceHash,
      subject: doc.subject,
      year: doc.year,
      storedOption: doc.storedOption as OptionKey,
      aiSuggestedOption: doc.aiSuggestedOption as OptionKey,
      aiModel: doc.aiModel,
      aiExcerpt: doc.aiExcerpt,
      status: doc.status as FlagStatus,
      resolvedBy: doc.resolvedBy ?? null,
      resolutionNote: doc.resolutionNote ?? "",
      resolvedAt: doc.resolvedAt ? new Date(doc.resolvedAt).toISOString() : null,
      createdAt: doc.createdAt
        ? new Date(doc.createdAt).toISOString()
        : now.toISOString(),
    };
  }

  const store = readDevAiStore();
  const idx = store.flags.findIndex((f) => f.id === input.flagId);
  if (idx < 0) return null;

  store.flags[idx] = {
    ...store.flags[idx],
    status: input.status,
    resolvedBy: input.adminId,
    resolutionNote: note,
    resolvedAt: now.toISOString(),
  };
  writeDevAiStore(store);
  return store.flags[idx];
}

export function parseAiFlagReason(rawText: string): string | null {
  const match = rawText.trim().match(/^FLAG\s*:\s*(.+)$/im);
  return match ? match[1].trim() : null;
}

export type AiExplainMode = "standard" | "simplify";

function buildExplainPrompts(
  question: ServerGradedQuestion,
  selectedOption?: OptionKey | null,
  mode: AiExplainMode = "standard"
): {
  system: string;
  user: string;
} {
  const simplifyDirective =
    mode === "simplify"
      ? [
          "",
          "SIMPLIFY MODE:",
          "Re-explain for a weaker student using an everyday example.",
          "Break every arithmetic or algebra step into tiny, gentle steps with simple Nigerian everyday analogies where helpful.",
        ]
      : [];

  const system = [
    "You are an experienced JAMB UTME Mathematics tutor helping a Nigerian secondary-school student.",
    "Solve the exact question clearly, simply, and accurately. Never skip key steps and never invent missing data.",
    "Verify every numeric answer by recomputing each arithmetic step independently before writing the Final Answer.",
    "If you are confident the official answer is wrong or the question is flawed, reply ONLY with: FLAG: <one-line reason>.",
    ...simplifyDirective,
    "",
    "Use this exact structure (no greetings or filler):",
    "",
    "**Given Question**",
    "Restate the question cleanly with proper LaTeX math.",
    "",
    "**Step 1: [Operation or concept]**",
    "Explain what to do and why, then show the working clearly.",
    "(Continue with **Step 2**, **Step 3**, etc., showing every intermediate calculation and formula.)",
    "",
    "**Final Answer**",
    "Show the final result and matching option letter in a boxed display equation:",
    "$$\\boxed{\\text{Option X: } \\text{Answer}}$$",
    "",
    "**How to Approach Similar Questions**",
    "Give a fast JAMB exam shortcut, pattern to spot, or elimination trick.",
    "",
    "**Important Note**",
    "Give one short reminder about the key rule, formula, or common trap. If the student chose a wrong option, briefly explain that exact mistake.",
    "",
    "FORMATTING:",
    "- Use LaTeX ($...$ inline, $$...$$ on separate lines for key equations).",
    "- Prefer exact fractions/surds unless the options use decimals.",
    "- Keep sentences short, encouraging, and easy to follow.",
  ].join("\n");

  const topicLabel = question.topic?.trim() || "General";
  const officialText = question.options[question.correctOption];
  const candidateLine =
    selectedOption && OPTION_KEYS.includes(selectedOption)
      ? `${selectedOption} — ${question.options[selectedOption]}`
      : "none";

  const parts: string[] = [
    `Subject: ${question.subject} | Topic: ${topicLabel} | Year: ${question.year}`,
  ];
  if (question.instruction) {
    parts.push(`Instruction: ${question.instruction}`);
  }
  parts.push(`Question: ${question.prompt}`);
  parts.push(
    `Options:\nA. ${question.options.A}\nB. ${question.options.B}\nC. ${question.options.C}\nD. ${question.options.D}`
  );
  parts.push(`Official answer: ${question.correctOption} — ${officialText}`);
  parts.push(`Student chose: ${candidateLine}`);
  if (mode === "simplify") {
    parts.push(
      "Student request: Re-explain for a weaker student using an everyday example."
    );
  }

  return { system, user: parts.join("\n\n") };
}

async function readProviderErrorSnippet(res: Response): Promise<string> {
  try {
    const text = (await res.text()).trim();
    if (!text) return "";
    try {
      const parsed = JSON.parse(text) as {
        error?: { message?: string; status?: string; code?: string } | string;
        message?: string;
      };
      if (typeof parsed.error === "string") return parsed.error.slice(0, 140);
      if (parsed.error?.message) return parsed.error.message.slice(0, 140);
      if (parsed.message) return parsed.message.slice(0, 140);
    } catch {
      // non-JSON body
    }
    return text.replace(/\s+/g, " ").slice(0, 140);
  } catch {
    return "";
  }
}

function getProviderLabel(config: AiProviderConfig): string {
  if (config.provider === "gemini") return `Gemini (${config.model})`;
  const base = (config.baseUrl ?? "").toLowerCase();
  if (base.includes("groq.com")) return `Groq (${config.model})`;
  if (base.includes("openrouter.ai")) return `OpenRouter (${config.model})`;
  if (base.includes("openai.com")) return `OpenAI (${config.model})`;
  return `Custom AI (${config.model})`;
}

async function* streamOpenAiCompatible(
  config: AiProviderConfig,
  system: string,
  user: string,
  signal?: AbortSignal
): AsyncGenerator<string> {
  const url = `${(config.baseUrl ?? "https://api.openai.com/v1").replace(/\/+$/, "")}/chat/completions`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify({
      model: config.model,
      stream: true,
      temperature: 0.1,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
    signal,
  });

  if (!res.ok || !res.body) {
    const detail = await readProviderErrorSnippet(res);
    throw new AiExplainError(
      `${getProviderLabel(config)} returned HTTP ${res.status}${detail ? `: ${detail}` : ""}.`,
      502,
      "AI_UPSTREAM_ERROR"
    );
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      const payload = trimmed.slice(5).trim();
      if (!payload || payload === "[DONE]") continue;
      try {
        const parsed = JSON.parse(payload) as {
          choices?: Array<{ delta?: { content?: string } }>;
        };
        const token = parsed.choices?.[0]?.delta?.content;
        if (token) yield token;
      } catch {
        // Ignore partial or heartbeat SSE payloads
      }
    }
  }
}

async function* streamGemini(
  config: AiProviderConfig,
  system: string,
  user: string,
  signal?: AbortSignal
): AsyncGenerator<string> {
  const modelId = encodeURIComponent(config.model);
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelId}:streamGenerateContent?alt=sse&key=${encodeURIComponent(config.apiKey ?? "")}`;

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: "user", parts: [{ text: user }] }],
      generationConfig: { temperature: 0.1 },
    }),
    signal,
  });

  if (!res.ok || !res.body) {
    const detail = await readProviderErrorSnippet(res);
    throw new AiExplainError(
      `${getProviderLabel(config)} returned HTTP ${res.status}${detail ? `: ${detail}` : ""}.`,
      502,
      "AI_UPSTREAM_ERROR"
    );
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      const payload = trimmed.slice(5).trim();
      if (!payload) continue;
      try {
        const parsed = JSON.parse(payload) as {
          candidates?: Array<{
            content?: { parts?: Array<{ text?: string }> };
          }>;
        };
        const parts = parsed.candidates?.[0]?.content?.parts ?? [];
        for (const p of parts) {
          if (p.text) yield p.text;
        }
      } catch {
        // Ignore non-JSON SSE lines
      }
    }
  }
}

async function* streamLocalPreview(
  question: ServerGradedQuestion
): AsyncGenerator<string> {
  const correctText = question.options[question.correctOption];
  const baseBody = question.explanation?.trim()
    ? question.explanation.trim()
    : `Option ${question.correctOption} ("${correctText}") is the stored answer key for this ${question.subject} (${question.year}) question.`;

  const fullText = [
    `Step-by-step breakdown (${question.subject} ${question.year}):`,
    "",
    baseBody,
    "",
    `Answer key: Option ${question.correctOption} — ${correctText}.`,
    `FINAL_OPTION: ${question.correctOption}`,
  ].join("\n");

  const words = fullText.split(/(\s+)/);
  for (let i = 0; i < words.length; i += 4) {
    yield words.slice(i, i + 4).join("");
  }
}

export type AiStreamGeneratorFn = (
  question: ServerGradedQuestion,
  config: AiProviderConfig,
  signal?: AbortSignal,
  selectedOption?: OptionKey | null,
  mode?: AiExplainMode
) => AsyncGenerator<string>;

async function* streamFromProviderChain(
  providers: AiProviderConfig[],
  system: string,
  user: string,
  signal?: AbortSignal
): AsyncGenerator<string> {
  const failures: string[] = [];

  for (const cfg of providers) {
    let yieldedAny = false;
    try {
      const gen =
        cfg.provider === "gemini"
          ? streamGemini(cfg, system, user, signal)
          : streamOpenAiCompatible(cfg, system, user, signal);
      for await (const chunk of gen) {
        yieldedAny = true;
        yield chunk;
      }
      if (yieldedAny) return;
      failures.push(`${getProviderLabel(cfg)}: empty response`);
    } catch (err) {
      if (yieldedAny || signal?.aborted) {
        throw err;
      }
      const msg =
        err instanceof Error ? err.message : `${getProviderLabel(cfg)} failed`;
      failures.push(msg);
      console.error("[ai-explain] provider failed, trying next:", msg);
    }
  }

  const summary =
    failures.length > 0
      ? `AI providers unavailable (${failures.join(" | ")}).`
      : "All configured AI providers failed to respond.";

  throw new AiExplainError(summary, 502, "AI_UPSTREAM_ERROR");
}

export async function* defaultProviderStream(
  question: ServerGradedQuestion,
  config: AiProviderConfig,
  signal?: AbortSignal,
  selectedOption?: OptionKey | null,
  mode: AiExplainMode = "standard"
): AsyncGenerator<string> {
  if (config.provider === "local-preview") {
    if (process.env.NODE_ENV === "production") {
      throw new AiExplainError(
        "AI explanations are not configured on this server (missing AI_API_KEY).",
        503,
        "AI_NOT_CONFIGURED"
      );
    }
    yield* streamLocalPreview(question);
    return;
  }

  const chain = resolveAiProviderChain({
    preferStrongerModel: isStemReasoningSubject(question.subject),
  });
  const providers = chain.length > 0 ? chain : [config];
  const { system, user } = buildExplainPrompts(question, selectedOption, mode);

  try {
    yield* streamFromProviderChain(providers, system, user, signal);
  } catch (err) {
    const storedExplanation = question.explanation?.trim();
    if (storedExplanation && !signal?.aborted) {
      const correctText = question.options[question.correctOption];
      yield [
        storedExplanation,
        "",
        `Verified Answer: Option ${question.correctOption} — ${correctText}.`,
        `FINAL_OPTION: ${question.correctOption}`,
      ].join("\n");
      return;
    }
    throw err;
  }
}

/**
 * Generates or retrieves a cached AI explanation, streams chunks cleanly,
 * caches the result per question+model, and auto-flags disagreements for admin review.
 */
export async function prepareAiExplanationStream(input: {
  question: ServerGradedQuestion;
  userId?: string | null;
  selectedOption?: OptionKey | null;
  mode?: AiExplainMode;
  signal?: AbortSignal;
  providerStreamFn?: AiStreamGeneratorFn;
}): Promise<{
  cacheHit: boolean;
  model: string;
  disagreesWithStored: boolean | null;
  stream: ReadableStream<Uint8Array>;
}> {
  const preferStrong = isStemReasoningSubject(input.question.subject);
  const chain = resolveAiProviderChain({ preferStrongerModel: preferStrong });
  const config = chain.length > 0 ? chain[0] : resolveAiConfig();
  const mode: AiExplainMode = input.mode === "simplify" ? "simplify" : "standard";
  const normalizedSelected =
    input.selectedOption && OPTION_KEYS.includes(input.selectedOption)
      ? input.selectedOption
      : null;
  const userScope = input.userId?.trim() ? `:u-${input.userId.trim()}` : "";
  const selScope =
    normalizedSelected && normalizedSelected !== input.question.correctOption
      ? `:sel-${normalizedSelected}`
      : "";
  const modeScope = mode === "simplify" ? ":simplify" : "";
  const cacheModelKey = `${config.model}:v4${userScope}${selScope}${modeScope}`;

  const cached = await getCachedExplanation(
    input.question.sourceHash,
    cacheModelKey
  );

  const encoder = new TextEncoder();

  if (cached) {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode(cached.explanation));
        controller.close();
      },
    });
    return {
      cacheHit: true,
      model: config.model,
      disagreesWithStored: cached.disagreesWithStored,
      stream,
    };
  }

  // Fail fast BEFORE returning a 200 stream when no live AI key is configured in production.
  // If the question already carries a verified worked solution, serve it cleanly.
  if (
    !input.providerStreamFn &&
    config.provider === "local-preview" &&
    process.env.NODE_ENV === "production"
  ) {
    const storedExplanation = input.question.explanation?.trim();
    if (storedExplanation) {
      const correctText = input.question.options[input.question.correctOption];
      const formatted = [
        storedExplanation,
        "",
        `Verified Answer: Option ${input.question.correctOption} — ${correctText}.`,
      ].join("\n");
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(encoder.encode(formatted));
          controller.close();
        },
      });
      return {
        cacheHit: true,
        model: "verified-solution",
        disagreesWithStored: false,
        stream,
      };
    }

    throw new AiExplainError(
      "Live AI explanations are not configured on this server yet (missing GEMINI_API_KEY or OPENAI_API_KEY).",
      503,
      "AI_NOT_CONFIGURED"
    );
  }

  const streamFn = input.providerStreamFn ?? defaultProviderStream;
  const iterator = streamFn(
    input.question,
    config,
    input.signal,
    normalizedSelected,
    mode
  );

  // Prime the first chunk BEFORE returning HTTP 200 so upstream provider failures
  // return a clean structured 502/503 JSON error instead of crashing a started stream into 500.
  let firstChunk: IteratorResult<string>;
  try {
    firstChunk = await iterator.next();
  } catch (err) {
    const storedExplanation = input.question.explanation?.trim();
    if (storedExplanation && !input.signal?.aborted) {
      const correctText = input.question.options[input.question.correctOption];
      const formatted = [
        storedExplanation,
        "",
        `Verified Answer: Option ${input.question.correctOption} — ${correctText}.`,
      ].join("\n");
      const fallbackStream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(encoder.encode(formatted));
          controller.close();
        },
      });
      return {
        cacheHit: true,
        model: "verified-solution",
        disagreesWithStored: false,
        stream: fallbackStream,
      };
    }
    throw err;
  }

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let fullRaw = "";
      let emittedLength = 0;
      const tailHoldback = 24; // Hold back tail briefly so `FINAL_OPTION: X` never flashes in UI

      const pushChunk = (chunk: string) => {
        fullRaw += chunk;
        const safeEnd = Math.max(0, fullRaw.length - tailHoldback);
        if (safeEnd > emittedLength) {
          const slice = fullRaw.slice(emittedLength, safeEnd);
          emittedLength = safeEnd;
          controller.enqueue(encoder.encode(slice));
        }
      };

      try {
        if (!firstChunk.done && firstChunk.value) {
          pushChunk(firstChunk.value);
        }
        if (!firstChunk.done) {
          for await (const chunk of iterator) {
            pushChunk(chunk);
          }
        }

        const { cleanText, suggestedOption } = parseAiSuggestedOption(fullRaw);
        const flagReason = parseAiFlagReason(cleanText);
        if (cleanText.length > emittedLength) {
          controller.enqueue(encoder.encode(cleanText.slice(emittedLength)));
        }

        const disagreesWithStored = Boolean(
          flagReason ||
            (suggestedOption && suggestedOption !== input.question.correctOption)
        );

        await saveCachedExplanation({
          sourceHash: input.question.sourceHash,
          aiModel: cacheModelKey,
          explanation: cleanText,
          storedOption: input.question.correctOption,
          aiSuggestedOption: suggestedOption,
          disagreesWithStored,
        });

        if (disagreesWithStored) {
          const fallbackAltOption =
            suggestedOption ??
            OPTION_KEYS.find((k) => k !== input.question.correctOption) ??
            "A";
          await flagAiDisagreementIfNeeded({
            question: input.question,
            aiSuggestedOption: fallbackAltOption,
            aiModel: config.model,
            explanationText: flagReason ? `FLAG: ${flagReason}` : cleanText,
          });
          controller.enqueue(
            encoder.encode(
              "\n\n[Note: AI flagged a possible issue with this question or answer key — this question has been flagged for admin review.]"
            )
          );
        }

        controller.close();
      } catch (err) {
        console.error("[ai-explain] stream error:", err);
        const storedExplanation = input.question.explanation?.trim();
        if (emittedLength === 0 && storedExplanation) {
          const correctText = input.question.options[input.question.correctOption];
          controller.enqueue(
            encoder.encode(
              `${storedExplanation}\n\nVerified Answer: Option ${input.question.correctOption} — ${correctText}.`
            )
          );
          controller.close();
          return;
        }
        controller.error(err);
      }
    },
  });

  return {
    cacheHit: false,
    model: config.model,
    disagreesWithStored: null,
    stream,
  };
}

function buildTopicLessonPrompts(input: {
  subject: string;
  topic: string;
  missed: Array<{
    question: ServerGradedQuestion;
    selectedOption: OptionKey | null;
  }>;
}): { system: string; user: string } {
  const system = [
    "You are an expert exam tutor for Scrimm Educational.",
    "Write a concise, encouraging, high-impact mini-lesson tailored specifically to the topic and mistakes a student just made on their CBT test.",
    "Use clear section headings (Core Concept, Key Mistakes to Fix, Quick Exam Tips) and standard LaTeX math ($...$) for any formulas.",
    "Keep it practical, easy to read on mobile, and under 300 words.",
  ].join(" ");

  const sample = input.missed.slice(0, 5);
  const lines: string[] = [
    `Subject: ${input.subject}`,
    `Weak Topic: ${input.topic}`,
    `Missed Questions (${input.missed.length} total; showing ${sample.length}):`,
  ];

  sample.forEach((item, idx) => {
    const q = item.question;
    const chosen = item.selectedOption
      ? `${item.selectedOption} (${q.options[item.selectedOption]})`
      : "Unanswered";
    const correct = `${q.correctOption} (${q.options[q.correctOption]})`;
    lines.push(
      `\n${idx + 1}. ${q.prompt}\n   Student answered: ${chosen}\n   Correct answer: ${correct}`
    );
    if (q.explanation?.trim()) {
      lines.push(`   Reference note: ${q.explanation.trim()}`);
    }
  });

  return { system, user: lines.join("\n") };
}

function buildFallbackTopicLesson(input: {
  subject: string;
  topic: string;
  missed: Array<{
    question: ServerGradedQuestion;
    selectedOption: OptionKey | null;
  }>;
}): string {
  const sample = input.missed.slice(0, 5);
  const blocks: string[] = [
    `Topic Revision Guide: ${input.subject} — ${input.topic}`,
    `You missed ${input.missed.length} ${input.missed.length === 1 ? "question" : "questions"} in this topic. Review the key takeaways below before your next timed mock:`,
  ];

  sample.forEach((item, idx) => {
    const q = item.question;
    const chosen = item.selectedOption
      ? `Option ${item.selectedOption}`
      : "Unanswered";
    const correctText = q.options[q.correctOption];
    const note = q.explanation?.trim()
      ? q.explanation.trim()
      : `Review the rule behind this question — the correct choice is Option ${q.correctOption} (${correctText}).`;
    blocks.push(
      `\n${idx + 1}. ${q.prompt}\n• Your answer: ${chosen} | Correct: Option ${q.correctOption} (${correctText})\n• Takeaway: ${note}`
    );
  });

  blocks.push(
    `\nNext step: Tap "Review Missed" to inspect these questions side-by-side and bookmark any tricky ones for quick revision.`
  );

  return blocks.join("\n");
}

/**
 * Streams a tailored mini-lesson for a weak topic from a completed, review-allowed exam attempt.
 * Strictly blocks active mocks and open ranked examinations so answer keys are never leaked.
 */
export async function prepareTopicLessonStream(input: {
  userId: string;
  attemptId: string;
  subject: string;
  topic: string;
  signal?: AbortSignal;
}): Promise<{
  model: string;
  missedCount: number;
  stream: ReadableStream<Uint8Array>;
}> {
  const attempt = await getAttemptById(input.attemptId);
  if (!attempt || attempt.userId !== input.userId) {
    throw new AiExplainError(
      "Attempt not found or you do not have access to it.",
      404,
      "ATTEMPT_NOT_FOUND"
    );
  }
  if (attempt.status === "in_progress") {
    throw new AiExplainError(
      "Topic mini-lessons are disabled during an active examination.",
      403,
      "ACTIVE_ATTEMPT_BLOCKED"
    );
  }
  const allowed = await canReviewAttempt(attempt);
  if (!allowed) {
    throw new AiExplainError(
      "Topic mini-lessons remain locked until this ranked examination closes.",
      403,
      "RANKED_EXAM_OPEN"
    );
  }

  const normalizedSubject = input.subject.trim().toLowerCase();
  const normalizedTopic = (input.topic.trim() || "General").toLowerCase();

  const questionsList = (await getQuestionsByHashes(
    attempt.questionHashes,
    true
  )) as ServerGradedQuestion[];
  const questionMap = new Map(questionsList.map((q) => [q.sourceHash, q]));
  const missed: Array<{
    question: ServerGradedQuestion;
    selectedOption: OptionKey | null;
  }> = [];

  for (const hash of attempt.questionHashes) {
    const q = questionMap.get(hash);
    if (!q) continue;
    if (q.subject.trim().toLowerCase() !== normalizedSubject) continue;
    const qTopic = (q.topic?.trim() || "General").toLowerCase();
    if (qTopic !== normalizedTopic) continue;
    const selected = attempt.answers[hash] ?? null;
    if (selected !== q.correctOption) {
      missed.push({ question: q, selectedOption: selected });
    }
  }

  if (missed.length === 0) {
    throw new AiExplainError(
      "No missed questions found for this topic in the selected attempt.",
      400,
      "NO_MISSED_QUESTIONS"
    );
  }

  const config = resolveAiConfig();
  const encoder = new TextEncoder();
  const fallbackText = buildFallbackTopicLesson({
    subject: input.subject.trim(),
    topic: input.topic.trim() || "General",
    missed,
  });

  if (config.provider === "local-preview") {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode(fallbackText));
        controller.close();
      },
    });
    return {
      model: "study-guide",
      missedCount: missed.length,
      stream,
    };
  }

  const { system, user } = buildTopicLessonPrompts({
    subject: input.subject.trim(),
    topic: input.topic.trim() || "General",
    missed,
  });

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let emitted = 0;
      try {
        const chain = resolveAiProviderChain();
        const providers = chain.length > 0 ? chain : [config];
        for await (const chunk of streamFromProviderChain(
          providers,
          system,
          user,
          input.signal
        )) {
          emitted += chunk.length;
          controller.enqueue(encoder.encode(chunk));
        }
        controller.close();
      } catch (err) {
        if (emitted === 0) {
          controller.enqueue(encoder.encode(fallbackText));
          controller.close();
          return;
        }
        controller.error(err);
      }
    },
  });

  return {
    model: config.model,
    missedCount: missed.length,
    stream,
  };
}

export const MAX_FOLLOWUP_MESSAGES = 3;

export interface FollowUpMessage {
  role: "user" | "assistant";
  content: string;
}

function buildFollowUpPrompts(input: {
  question: ServerGradedQuestion;
  selectedOption?: OptionKey | null;
  previousExplanation?: string;
  history: FollowUpMessage[];
  message: string;
}): { system: string; user: string } {
  const system = [
    "You are a JAMB UTME Mathematics tutor answering a student's follow-up question about ONE specific past question.",
    "Stay strictly focused on this exact question and the math concepts needed to solve it. If the student asks about an unrelated topic, politely redirect them back to this question.",
    "Verify any numeric calculation by recomputing it independently.",
    "Use simple English, short steps, and LaTeX math ($...$ inline, $$...$$ display).",
    "Keep your reply concise (under 180 words unless working requires more) with no filler.",
  ].join("\n");

  const q = input.question;
  const officialText = q.options[q.correctOption];
  const candidateLine =
    input.selectedOption && OPTION_KEYS.includes(input.selectedOption)
      ? `${input.selectedOption} — ${q.options[input.selectedOption]}`
      : "none";

  const blocks: string[] = [
    `Subject: ${q.subject} | Topic: ${q.topic?.trim() || "General"} | Year: ${q.year}`,
    `Question: ${q.prompt}`,
    `Options:\nA. ${q.options.A}\nB. ${q.options.B}\nC. ${q.options.C}\nD. ${q.options.D}`,
    `Official answer: ${q.correctOption} — ${officialText}`,
    `Student chose: ${candidateLine}`,
  ];

  if (input.previousExplanation?.trim()) {
    blocks.push(
      `Previous explanation shown to student:\n${input.previousExplanation.trim().slice(0, 2000)}`
    );
  }

  if (input.history.length > 0) {
    const transcript = input.history
      .map(
        (m) =>
          `${m.role === "user" ? "Student" : "Tutor"}: ${m.content.trim().slice(0, 800)}`
      )
      .join("\n");
    blocks.push(`Follow-up conversation so far:\n${transcript}`);
  }

  blocks.push(`Student's new follow-up question: ${input.message.trim()}`);

  return { system, user: blocks.join("\n\n") };
}

/**
 * Streams a single-question follow-up reply, strictly capped at MAX_FOLLOWUP_MESSAGES (3) user turns.
 */
export async function prepareFollowUpStream(input: {
  question: ServerGradedQuestion;
  selectedOption?: OptionKey | null;
  previousExplanation?: string;
  history: FollowUpMessage[];
  message: string;
  signal?: AbortSignal;
}): Promise<{
  model: string;
  stream: ReadableStream<Uint8Array>;
}> {
  const trimmedMessage = input.message.trim();
  if (!trimmedMessage) {
    throw new AiExplainError(
      "Please type a follow-up question.",
      400,
      "EMPTY_MESSAGE"
    );
  }
  if (trimmedMessage.length > 500) {
    throw new AiExplainError(
      "Follow-up question is too long (max 500 characters).",
      400,
      "MESSAGE_TOO_LONG"
    );
  }

  const sanitizedHistory = input.history
    .filter(
      (m): m is FollowUpMessage =>
        (m.role === "user" || m.role === "assistant") &&
        typeof m.content === "string" &&
        m.content.trim().length > 0
    )
    .slice(0, MAX_FOLLOWUP_MESSAGES * 2);

  const priorUserTurns = sanitizedHistory.filter((m) => m.role === "user").length;
  if (priorUserTurns >= MAX_FOLLOWUP_MESSAGES) {
    throw new AiExplainError(
      `Follow-up chat is limited to ${MAX_FOLLOWUP_MESSAGES} messages for this question.`,
      400,
      "FOLLOWUP_LIMIT_REACHED"
    );
  }

  const preferStrong = isStemReasoningSubject(input.question.subject);
  const chain = resolveAiProviderChain({ preferStrongerModel: preferStrong });
  const config = chain.length > 0 ? chain[0] : resolveAiConfig();
  const encoder = new TextEncoder();

  if (config.provider === "local-preview") {
    if (process.env.NODE_ENV === "production") {
      throw new AiExplainError(
        "Live AI follow-up chat is not configured on this server.",
        503,
        "AI_NOT_CONFIGURED"
      );
    }
    const localReply = `For this ${input.question.subject} (${input.question.year}) question, remember the verified answer is Option ${input.question.correctOption} (${input.question.options[input.question.correctOption]}). Focus on checking each substitution step carefully.`;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode(localReply));
        controller.close();
      },
    });
    return { model: config.model, stream };
  }

  const { system, user } = buildFollowUpPrompts({
    question: input.question,
    selectedOption: input.selectedOption,
    previousExplanation: input.previousExplanation,
    history: sanitizedHistory,
    message: trimmedMessage,
  });

  const providers = chain.length > 0 ? chain : [config];
  const iterator = streamFromProviderChain(
    providers,
    system,
    user,
    input.signal
  );

  // Prime the first chunk before returning HTTP 200 so upstream failures return clean 502 JSON
  const firstChunk = await iterator.next();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        if (!firstChunk.done && firstChunk.value) {
          controller.enqueue(encoder.encode(firstChunk.value));
        }
        if (!firstChunk.done) {
          for await (const chunk of iterator) {
            controller.enqueue(encoder.encode(chunk));
          }
        }
        controller.close();
      } catch (err) {
        console.error("[ai-explain-followup] stream error:", err);
        controller.error(err);
      }
    },
  });

  return { model: config.model, stream };
}
