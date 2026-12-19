import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { connectDB } from "@/lib/db";
import {
  getPracticeQuestions,
  getQuestionsByHashes,
  type ClientQuestion,
  type ServerGradedQuestion,
} from "@/lib/question-bank";
import type { StudyField } from "@/lib/user-store";
import { AuditLog } from "@/models/AuditLog";
import { ExamAttempt, type AttemptStatus } from "@/models/ExamAttempt";
import {
  ExamWindow,
  type SittingType,
  type WindowStatus,
} from "@/models/ExamWindow";
import { OPTION_KEYS, type OptionKey } from "@/models/Question";
import {
  RankedExam,
  type ExamCategory,
  type RankedExamStatus,
} from "@/models/RankedExam";

export interface SubjectScoreBreakdown {
  subject: string;
  correct: number;
  total: number;
  scoreOutOf100: number;
}

export interface InvalidationMetadata {
  invalidatedAt: string;
  invalidatedBy: string;
  reason: string;
}

export interface StoredRankedExam {
  id: string;
  title: string;
  description: string;
  category: ExamCategory;
  subject: string | null;
  subjects: string[];
  questionHashes: string[];
  totalQuestions: number;
  durationMinutes: number;
  totalMarks: number;
  weekKey: string;
  status: RankedExamStatus;
  rankingEligible: boolean;
  openAt: string;
  closeAt: string;
  createdBy: string;
  createdAt: string;
}

export interface StoredExamWindow {
  id: string;
  rankedExamId: string;
  sitting: SittingType;
  opensAt: string;
  latestStartAt: string;
  closesAt: string;
  status: WindowStatus;
}

export interface StoredExamAttempt {
  id: string;
  userId: string;
  mode: "mock" | "ranked";
  category: ExamCategory;
  field: StudyField | null;
  subjects: string[];
  rankedExamId: string | null;
  windowId: string | null;
  sitting: SittingType | null;
  isOfficial: boolean;
  activeSessionToken: string;
  questionHashes: string[];
  answers: Record<string, OptionKey>;
  startedAt: string;
  deadlineAt: string;
  submittedAt: string | null;
  status: AttemptStatus;
  score: number;
  maxScore: number;
  percentage: number;
  timeTakenSeconds: number;
  subjectBreakdown: SubjectScoreBreakdown[];
  rankingEligible: boolean;
  invalidation: InvalidationMetadata | null;
  tabSwitchCount?: number;
  flaggedReason?: string | null;
  createdAt: string;
}

export interface StoredAuditLog {
  id: string;
  adminId: string;
  action: string;
  targetType: string;
  targetId: string;
  reason: string;
  before: unknown;
  after: unknown;
  createdAt: string;
}

interface DevExamStore {
  rankedExams: StoredRankedExam[];
  windows: StoredExamWindow[];
  attempts: StoredExamAttempt[];
  auditLogs: StoredAuditLog[];
}

export class ExamError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 400, code = "EXAM_ERROR") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// Per-key in-process async mutex to serialize concurrent start/submit calls
const mutexChains = new Map<string, Promise<unknown>>();

async function withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const previous = mutexChains.get(key) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  mutexChains.set(key, previous.then(() => current));

  await previous;
  try {
    return await fn();
  } finally {
    release();
    if (mutexChains.get(key) === current) {
      mutexChains.delete(key);
    }
  }
}

function isDbConfigured(): boolean {
  return Boolean(process.env.MONGODB_URI && process.env.MONGODB_URI.trim());
}

function ensureDevFallbackAllowed() {
  if (!isDbConfigured() && process.env.NODE_ENV === "production") {
    throw new Error("MONGODB_URI is required in production.");
  }
}

function getDevExamStorePath(): string {
  if (process.env.SCRIMM_DEV_EXAM_STORE_FILE) {
    return process.env.SCRIMM_DEV_EXAM_STORE_FILE;
  }
  return path.resolve(
    /*turbopackIgnore: true*/ process.cwd(),
    ".next",
    "dev-exams.json"
  );
}

function readDevStore(): DevExamStore {
  const filePath = getDevExamStorePath();
  if (!fs.existsSync(/*turbopackIgnore: true*/ filePath)) {
    return { rankedExams: [], windows: [], attempts: [], auditLogs: [] };
  }
  try {
    const raw = fs.readFileSync(/*turbopackIgnore: true*/ filePath, "utf8");
    const parsed = JSON.parse(raw) as Partial<DevExamStore>;
    return {
      rankedExams: Array.isArray(parsed.rankedExams) ? parsed.rankedExams : [],
      windows: Array.isArray(parsed.windows) ? parsed.windows : [],
      attempts: Array.isArray(parsed.attempts) ? parsed.attempts : [],
      auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
    };
  } catch {
    return { rankedExams: [], windows: [], attempts: [], auditLogs: [] };
  }
}

function writeDevStore(store: DevExamStore): void {
  const filePath = getDevExamStorePath();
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

function toIso(d: Date | string | null | undefined): string {
  if (!d) return new Date().toISOString();
  return d instanceof Date ? d.toISOString() : new Date(d).toISOString();
}

function mapMongoExam(doc: Record<string, unknown>): StoredRankedExam {
  return {
    id: String(doc._id),
    title: String(doc.title ?? ""),
    description: String(doc.description ?? ""),
    category: doc.category === "full_mock" ? "full_mock" : "subject",
    subject: typeof doc.subject === "string" ? doc.subject : null,
    subjects: Array.isArray(doc.subjects) ? (doc.subjects as string[]) : [],
    questionHashes: Array.isArray(doc.questionHashes)
      ? (doc.questionHashes as string[])
      : [],
    totalQuestions: Number(doc.totalQuestions ?? 0),
    durationMinutes: Number(doc.durationMinutes ?? 60),
    totalMarks: Number(doc.totalMarks ?? 100),
    weekKey: String(doc.weekKey ?? ""),
    status: (doc.status as RankedExamStatus) ?? "draft",
    rankingEligible: Boolean(doc.rankingEligible ?? true),
    openAt: toIso(doc.openAt as Date),
    closeAt: toIso(doc.closeAt as Date),
    createdBy: String(doc.createdBy ?? ""),
    createdAt: toIso(doc.createdAt as Date),
  };
}

function mapMongoWindow(doc: Record<string, unknown>): StoredExamWindow {
  return {
    id: String(doc._id),
    rankedExamId: String(doc.rankedExamId),
    sitting: doc.sitting === "evening" ? "evening" : "morning",
    opensAt: toIso(doc.opensAt as Date),
    latestStartAt: toIso(doc.latestStartAt as Date),
    closesAt: toIso(doc.closesAt as Date),
    status: (doc.status as WindowStatus) ?? "scheduled",
  };
}

function mapMongoAttempt(doc: Record<string, unknown>): StoredExamAttempt {
  const inv = doc.invalidation as
    | { invalidatedAt?: Date; invalidatedBy?: string; reason?: string }
    | null
    | undefined;
  return {
    id: String(doc._id),
    userId: String(doc.userId),
    mode: doc.mode === "ranked" ? "ranked" : "mock",
    category: doc.category === "subject" ? "subject" : "full_mock",
    field:
      doc.field === "science" ||
      doc.field === "arts" ||
      doc.field === "commercial"
        ? doc.field
        : null,
    subjects: Array.isArray(doc.subjects) ? (doc.subjects as string[]) : [],
    rankedExamId:
      typeof doc.rankedExamId === "string" ? doc.rankedExamId : null,
    windowId: typeof doc.windowId === "string" ? doc.windowId : null,
    sitting:
      doc.sitting === "morning" || doc.sitting === "evening"
        ? doc.sitting
        : null,
    isOfficial: Boolean(doc.isOfficial),
    activeSessionToken: String(doc.activeSessionToken ?? ""),
    questionHashes: Array.isArray(doc.questionHashes)
      ? (doc.questionHashes as string[])
      : [],
    answers:
      doc.answers && typeof doc.answers === "object"
        ? (doc.answers as Record<string, OptionKey>)
        : {},
    startedAt: toIso(doc.startedAt as Date),
    deadlineAt: toIso(doc.deadlineAt as Date),
    submittedAt: doc.submittedAt ? toIso(doc.submittedAt as Date) : null,
    status: (doc.status as AttemptStatus) ?? "in_progress",
    score: Number(doc.score ?? 0),
    maxScore: Number(doc.maxScore ?? 400),
    percentage: Number(doc.percentage ?? 0),
    timeTakenSeconds: Number(doc.timeTakenSeconds ?? 0),
    subjectBreakdown: Array.isArray(doc.subjectBreakdown)
      ? (doc.subjectBreakdown as SubjectScoreBreakdown[])
      : [],
    rankingEligible: Boolean(doc.rankingEligible ?? true),
    invalidation: inv
      ? {
          invalidatedAt: toIso(inv.invalidatedAt),
          invalidatedBy: String(inv.invalidatedBy ?? ""),
          reason: String(inv.reason ?? ""),
        }
      : null,
    tabSwitchCount: Number(doc.tabSwitchCount ?? 0),
    flaggedReason:
      typeof doc.flaggedReason === "string" && doc.flaggedReason.trim()
        ? doc.flaggedReason
        : null,
    createdAt: toIso(doc.createdAt as Date),
  };
}

function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function sanitizeAnswers(
  raw: Record<string, unknown> | undefined,
  allowedHashes: Set<string>
): Record<string, OptionKey> {
  const clean: Record<string, OptionKey> = {};
  if (!raw || typeof raw !== "object") return clean;
  for (const [hash, val] of Object.entries(raw)) {
    if (!allowedHashes.has(hash)) continue;
    const upper = typeof val === "string" ? val.trim().toUpperCase() : "";
    if ((OPTION_KEYS as readonly string[]).includes(upper)) {
      clean[hash] = upper as OptionKey;
    }
  }
  return clean;
}

export async function gradeAttemptAnswers(input: {
  questionHashes: string[];
  answers: Record<string, OptionKey>;
  category: ExamCategory;
  subjects: string[];
}): Promise<{
  score: number;
  maxScore: number;
  percentage: number;
  subjectBreakdown: SubjectScoreBreakdown[];
}> {
  const gradedQuestions = (await getQuestionsByHashes(
    input.questionHashes,
    true
  )) as ServerGradedQuestion[];

  const countsBySubject = new Map<string, { correct: number; total: number }>();
  for (const subj of input.subjects) {
    countsBySubject.set(subj, { correct: 0, total: 0 });
  }

  let totalCorrect = 0;
  for (const q of gradedQuestions) {
    const bucket = countsBySubject.get(q.subject) ?? { correct: 0, total: 0 };
    bucket.total += 1;
    if (input.answers[q.sourceHash] === q.correctOption) {
      bucket.correct += 1;
      totalCorrect += 1;
    }
    countsBySubject.set(q.subject, bucket);
  }

  const subjectBreakdown: SubjectScoreBreakdown[] = [];
  for (const [subject, stats] of countsBySubject.entries()) {
    if (stats.total === 0) continue;
    const scoreOutOf100 = Math.round((stats.correct / stats.total) * 100);
    subjectBreakdown.push({
      subject,
      correct: stats.correct,
      total: stats.total,
      scoreOutOf100,
    });
  }

  if (input.category === "subject") {
    const total = gradedQuestions.length || 1;
    const percentage = Math.round((totalCorrect / total) * 1000) / 10;
    return {
      score: Math.round((totalCorrect / total) * 100),
      maxScore: 100,
      percentage,
      subjectBreakdown,
    };
  }

  // Full Mock: each subject scored out of 100, total out of 400 (or 100 * N if fewer than 4 selected)
  const totalOutOfMax = subjectBreakdown.reduce(
    (sum, item) => sum + item.scoreOutOf100,
    0
  );
  const maxScore = Math.max(100, subjectBreakdown.length * 100);
  const percentage = Math.round((totalOutOfMax / maxScore) * 1000) / 10;

  return {
    score: totalOutOfMax,
    maxScore,
    percentage,
    subjectBreakdown,
  };
}

/**
 * Returns question hashes reserved by any scheduled or open ranked examination
 * so Practice Mode hides them until the ranked examination closes.
 */
export async function getHiddenRankedQuestionHashes(): Promise<Set<string>> {
  ensureDevFallbackAllowed();
  const hidden = new Set<string>();

  if (isDbConfigured()) {
    await connectDB();
    const exams = await RankedExam.find({
      status: { $in: ["scheduled", "open"] },
    })
      .select("questionHashes")
      .lean();
    for (const exam of exams) {
      for (const h of exam.questionHashes ?? []) {
        hidden.add(h);
      }
    }
    return hidden;
  }

  const store = readDevStore();
  for (const exam of store.rankedExams) {
    if (exam.status === "scheduled" || exam.status === "open") {
      for (const h of exam.questionHashes) {
        hidden.add(h);
      }
    }
  }
  return hidden;
}

/**
 * Determines whether answers & AI explanations may be revealed for a completed attempt.
 * Standard mocks unlock on submission; ranked exams stay locked until the exam closes.
 */
export async function canReviewAttempt(
  attempt: StoredExamAttempt
): Promise<boolean> {
  if (attempt.status === "in_progress") return false;
  if (attempt.mode === "mock") return true;
  if (!attempt.rankedExamId) return true;

  const exam = await getRankedExamById(attempt.rankedExamId);
  if (!exam) return false;
  return exam.status === "closed" || exam.status === "published";
}

export async function createRankedExamWithWindows(input: {
  adminId: string;
  title: string;
  description?: string;
  category: ExamCategory;
  subject?: string | null;
  subjects: string[];
  questionHashes: string[];
  durationMinutes: number;
  weekKey?: string;
  status?: RankedExamStatus;
  rankingEligible?: boolean;
  windows: Array<{
    sitting: SittingType;
    opensAt: Date | string;
    latestStartAt: Date | string;
    closesAt: Date | string;
    status?: WindowStatus;
  }>;
}): Promise<{ exam: StoredRankedExam; windows: StoredExamWindow[] }> {
  ensureDevFallbackAllowed();

  if (!input.title.trim()) {
    throw new ExamError("Examination title is required.", 400);
  }
  if (input.questionHashes.length === 0) {
    throw new ExamError("At least one question is required.", 400);
  }
  if (input.windows.length === 0) {
    throw new ExamError("At least one examination window is required.", 400);
  }

  const totalMarks = input.category === "full_mock" ? 400 : 100;
  const openAt = new Date(
    Math.min(...input.windows.map((w) => new Date(w.opensAt).getTime()))
  );
  const closeAt = new Date(
    Math.max(...input.windows.map((w) => new Date(w.closesAt).getTime()))
  );

  if (isDbConfigured()) {
    await connectDB();
    const examDoc = await RankedExam.create({
      title: input.title.trim(),
      description: input.description?.trim() ?? "",
      category: input.category,
      subject: input.category === "subject" ? (input.subject ?? input.subjects[0] ?? null) : null,
      subjects: input.subjects,
      questionHashes: input.questionHashes,
      totalQuestions: input.questionHashes.length,
      durationMinutes: input.durationMinutes,
      totalMarks,
      weekKey: input.weekKey ?? "",
      status: input.status ?? "scheduled",
      rankingEligible: input.rankingEligible ?? true,
      openAt,
      closeAt,
      createdBy: input.adminId,
    });

    const createdWindows: StoredExamWindow[] = [];
    for (const w of input.windows) {
      const winDoc = await ExamWindow.create({
        rankedExamId: examDoc._id,
        sitting: w.sitting,
        opensAt: new Date(w.opensAt),
        latestStartAt: new Date(w.latestStartAt),
        closesAt: new Date(w.closesAt),
        status: w.status ?? "scheduled",
      });
      createdWindows.push(mapMongoWindow(winDoc.toObject() as unknown as Record<string, unknown>));
    }

    return {
      exam: mapMongoExam(examDoc.toObject() as unknown as Record<string, unknown>),
      windows: createdWindows,
    };
  }

  const store = readDevStore();
  const examId = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  const exam: StoredRankedExam = {
    id: examId,
    title: input.title.trim(),
    description: input.description?.trim() ?? "",
    category: input.category,
    subject:
      input.category === "subject"
        ? (input.subject ?? input.subjects[0] ?? null)
        : null,
    subjects: input.subjects,
    questionHashes: [...input.questionHashes],
    totalQuestions: input.questionHashes.length,
    durationMinutes: input.durationMinutes,
    totalMarks,
    weekKey: input.weekKey ?? "",
    status: input.status ?? "scheduled",
    rankingEligible: input.rankingEligible ?? true,
    openAt: openAt.toISOString(),
    closeAt: closeAt.toISOString(),
    createdBy: input.adminId,
    createdAt: nowIso,
  };

  const windows: StoredExamWindow[] = input.windows.map((w) => ({
    id: crypto.randomUUID(),
    rankedExamId: examId,
    sitting: w.sitting,
    opensAt: new Date(w.opensAt).toISOString(),
    latestStartAt: new Date(w.latestStartAt).toISOString(),
    closesAt: new Date(w.closesAt).toISOString(),
    status: w.status ?? "scheduled",
  }));

  store.rankedExams.push(exam);
  store.windows.push(...windows);
  writeDevStore(store);
  return { exam, windows };
}

export async function getRankedExamById(
  examId: string
): Promise<StoredRankedExam | null> {
  ensureDevFallbackAllowed();
  if (isDbConfigured()) {
    await connectDB();
    const doc = await RankedExam.findById(examId).lean();
    return doc ? mapMongoExam(doc as unknown as Record<string, unknown>) : null;
  }
  const store = readDevStore();
  return store.rankedExams.find((e) => e.id === examId) ?? null;
}

export async function listRankedExamsWithWindows(): Promise<
  Array<{ exam: StoredRankedExam; windows: StoredExamWindow[] }>
> {
  ensureDevFallbackAllowed();
  if (isDbConfigured()) {
    await connectDB();
    const [exams, windows] = await Promise.all([
      RankedExam.find({ status: { $ne: "draft" } })
        .sort({ openAt: -1 })
        .lean(),
      ExamWindow.find().lean(),
    ]);
    const winsByExam = new Map<string, StoredExamWindow[]>();
    for (const w of windows) {
      const mapped = mapMongoWindow(w as unknown as Record<string, unknown>);
      const list = winsByExam.get(mapped.rankedExamId) ?? [];
      list.push(mapped);
      winsByExam.set(mapped.rankedExamId, list);
    }
    return exams.map((e) => {
      const mapped = mapMongoExam(e as unknown as Record<string, unknown>);
      return { exam: mapped, windows: winsByExam.get(mapped.id) ?? [] };
    });
  }

  const store = readDevStore();
  return store.rankedExams
    .filter((e) => e.status !== "draft")
    .sort((a, b) => new Date(b.openAt).getTime() - new Date(a.openAt).getTime())
    .map((exam) => ({
      exam,
      windows: store.windows.filter((w) => w.rankedExamId === exam.id),
    }));
}

export async function updateRankedExamStatus(
  examId: string,
  status: RankedExamStatus
): Promise<StoredRankedExam | null> {
  ensureDevFallbackAllowed();
  if (isDbConfigured()) {
    await connectDB();
    const doc = await RankedExam.findByIdAndUpdate(
      examId,
      { $set: { status } },
      { returnDocument: "after" }
    ).lean();
    return doc ? mapMongoExam(doc as unknown as Record<string, unknown>) : null;
  }
  const store = readDevStore();
  const idx = store.rankedExams.findIndex((e) => e.id === examId);
  if (idx < 0) return null;
  store.rankedExams[idx].status = status;
  writeDevStore(store);
  return store.rankedExams[idx];
}

async function finalizeAttemptInternal(
  attempt: StoredExamAttempt,
  mode: "submitted" | "auto_submitted",
  nowMs: number
): Promise<StoredExamAttempt> {
  if (
    attempt.status === "submitted" ||
    attempt.status === "auto_submitted" ||
    attempt.status === "invalidated" ||
    attempt.status === "cancelled"
  ) {
    return attempt;
  }

  const startedMs = new Date(attempt.startedAt).getTime();
  const deadlineMs = new Date(attempt.deadlineAt).getTime();
  const effectiveEndMs =
    mode === "auto_submitted" ? Math.min(nowMs, deadlineMs) : Math.min(nowMs, deadlineMs);
  const timeTakenSeconds = Math.max(
    1,
    Math.round((effectiveEndMs - startedMs) / 1000)
  );

  const graded = await gradeAttemptAnswers({
    questionHashes: attempt.questionHashes,
    answers: attempt.answers,
    category: attempt.category,
    subjects: attempt.subjects,
  });

  const tabSwitches = Number(attempt.tabSwitchCount ?? 0);
  const answeredCount = Object.keys(attempt.answers ?? {}).length;
  const flagParts: string[] = [];
  if (attempt.mode === "ranked") {
    if (tabSwitches >= 3) {
      flagParts.push(`Tab switches detected (${tabSwitches})`);
    }
    if (answeredCount >= 10 && timeTakenSeconds / answeredCount < 3) {
      const avgSec = (timeTakenSeconds / answeredCount).toFixed(1);
      flagParts.push(`Unusually fast pace (${avgSec}s/question)`);
    }
  }
  const flaggedReason =
    flagParts.length > 0 ? flagParts.join(" · ") : (attempt.flaggedReason ?? null);

  const submittedIso = new Date(effectiveEndMs).toISOString();

  if (isDbConfigured()) {
    await connectDB();
    const updated = await ExamAttempt.findOneAndUpdate(
      { _id: attempt.id, status: "in_progress" },
      {
        $set: {
          status: mode,
          submittedAt: new Date(effectiveEndMs),
          score: graded.score,
          maxScore: graded.maxScore,
          percentage: graded.percentage,
          timeTakenSeconds,
          subjectBreakdown: graded.subjectBreakdown,
          tabSwitchCount: tabSwitches,
          flaggedReason,
        },
      },
      { returnDocument: "after" }
    ).lean();

    if (updated) {
      return mapMongoAttempt(updated as unknown as Record<string, unknown>);
    }
    const existing = await ExamAttempt.findById(attempt.id).lean();
    if (!existing) throw new ExamError("Attempt not found.", 404);
    return mapMongoAttempt(existing as unknown as Record<string, unknown>);
  }

  const store = readDevStore();
  const idx = store.attempts.findIndex((a) => a.id === attempt.id);
  if (idx < 0) throw new ExamError("Attempt not found.", 404);
  if (store.attempts[idx].status !== "in_progress") {
    return store.attempts[idx];
  }
  store.attempts[idx] = {
    ...store.attempts[idx],
    status: mode,
    submittedAt: submittedIso,
    score: graded.score,
    maxScore: graded.maxScore,
    percentage: graded.percentage,
    timeTakenSeconds,
    subjectBreakdown: graded.subjectBreakdown,
    tabSwitchCount: tabSwitches,
    flaggedReason,
  };
  writeDevStore(store);
  return store.attempts[idx];
}

/**
 * Starts (or resumes) a server-timed standard Mock Exam:
 * English (up to 60) + up to 3 chosen subjects (up to 40 each), 2-hour server timer.
 */
export async function startMockExamAttempt(input: {
  userId: string;
  field: StudyField | null;
  subjects: string[];
  nowMs?: number;
}): Promise<{
  attempt: StoredExamAttempt;
  questions: ClientQuestion[];
  remainingSeconds: number;
  resumed: boolean;
}> {
  ensureDevFallbackAllowed();
  const nowMs = input.nowMs ?? Date.now();

  return withLock(`mock:${input.userId}`, async () => {
    const cleanedSubjects = [...new Set(input.subjects.map((s) => s.trim()).filter(Boolean))];
    if (!cleanedSubjects.includes("English") || cleanedSubjects.length > 4) {
      throw new ExamError(
        "Mock exam requires Use of English plus up to 3 optional subjects (4 max).",
        400
      );
    }

    // Check for existing in-progress mock attempt for this user
    let existingInProgress: StoredExamAttempt | null = null;
    if (isDbConfigured()) {
      await connectDB();
      const doc = await ExamAttempt.findOne({
        userId: input.userId,
        mode: "mock",
        status: "in_progress",
      }).lean();
      if (doc) {
        existingInProgress = mapMongoAttempt(doc as unknown as Record<string, unknown>);
      }
    } else {
      const store = readDevStore();
      existingInProgress =
        store.attempts.find(
          (a) =>
            a.userId === input.userId &&
            a.mode === "mock" &&
            a.status === "in_progress"
        ) ?? null;
    }

    if (existingInProgress) {
      const deadlineMs = new Date(existingInProgress.deadlineAt).getTime();
      if (nowMs >= deadlineMs) {
        await finalizeAttemptInternal(existingInProgress, "auto_submitted", nowMs);
      } else {
        const questions = (await getQuestionsByHashes(
          existingInProgress.questionHashes,
          false
        )) as ClientQuestion[];
        return {
          attempt: existingInProgress,
          questions,
          remainingSeconds: Math.max(
            0,
            Math.ceil((deadlineMs - nowMs) / 1000)
          ),
          resumed: true,
        };
      }
    }

    // Build question set excluding hidden ranked-exam questions
    const hiddenHashes = await getHiddenRankedQuestionHashes();
    const chosenHashes: string[] = [];

    for (const subj of cleanedSubjects) {
      const limit = subj === "English" ? 60 : 40;
      const bank = await getPracticeQuestions({
        subject: subj,
        excludeHashes: hiddenHashes,
      });
      const picked = shuffleArray(bank.questions)
        .slice(0, limit)
        .map((q) => q.sourceHash);
      chosenHashes.push(...picked);
    }

    if (chosenHashes.length === 0) {
      throw new ExamError("No questions available for selected subjects.", 400);
    }

    const durationMs = 2 * 60 * 60 * 1000; // 2 hours
    const startedAt = new Date(nowMs);
    const deadlineAt = new Date(nowMs + durationMs);
    const sessionToken = crypto.randomBytes(20).toString("hex");
    const category: ExamCategory =
      cleanedSubjects.length === 1 ? "subject" : "full_mock";
    const maxScore = category === "subject" ? 100 : cleanedSubjects.length * 100;

    let created: StoredExamAttempt;
    if (isDbConfigured()) {
      await connectDB();
      const doc = await ExamAttempt.create({
        userId: input.userId,
        mode: "mock",
        category,
        field: input.field,
        subjects: cleanedSubjects,
        rankedExamId: null,
        windowId: null,
        sitting: null,
        isOfficial: false,
        activeSessionToken: sessionToken,
        questionHashes: chosenHashes,
        answers: {},
        startedAt,
        deadlineAt,
        submittedAt: null,
        status: "in_progress",
        score: 0,
        maxScore,
        percentage: 0,
        timeTakenSeconds: 0,
        subjectBreakdown: [],
        rankingEligible: true,
        invalidation: null,
      });
      created = mapMongoAttempt(doc.toObject() as unknown as Record<string, unknown>);
    } else {
      const store = readDevStore();
      created = {
        id: crypto.randomUUID(),
        userId: input.userId,
        mode: "mock",
        category,
        field: input.field,
        subjects: cleanedSubjects,
        rankedExamId: null,
        windowId: null,
        sitting: null,
        isOfficial: false,
        activeSessionToken: sessionToken,
        questionHashes: chosenHashes,
        answers: {},
        startedAt: startedAt.toISOString(),
        deadlineAt: deadlineAt.toISOString(),
        submittedAt: null,
        status: "in_progress",
        score: 0,
        maxScore,
        percentage: 0,
        timeTakenSeconds: 0,
        subjectBreakdown: [],
        rankingEligible: true,
        invalidation: null,
        createdAt: startedAt.toISOString(),
      };
      store.attempts.push(created);
      writeDevStore(store);
    }

    const questions = (await getQuestionsByHashes(
      created.questionHashes,
      false
    )) as ClientQuestion[];

    return {
      attempt: created,
      questions,
      remainingSeconds: Math.ceil(durationMs / 1000),
      resumed: false,
    };
  });
}

/**
 * Starts (or resumes) an official Ranked Examination sitting with full server-side
 * window, sitting-lock, concurrency, and single-session enforcement.
 */
export async function startRankedExamAttempt(input: {
  userId: string;
  rankedExamId: string;
  sitting: SittingType;
  sessionToken?: string;
  selectedSubjects?: string[];
  nowMs?: number;
}): Promise<{
  attempt: StoredExamAttempt;
  questions: ClientQuestion[];
  remainingSeconds: number;
  resumed: boolean;
}> {
  ensureDevFallbackAllowed();
  const nowMs = input.nowMs ?? Date.now();

  return withLock(`ranked:${input.rankedExamId}:${input.userId}`, async () => {
    const exam = await getRankedExamById(input.rankedExamId);
    if (!exam) {
      throw new ExamError("Ranked examination not found.", 404, "EXAM_NOT_FOUND");
    }
    if (exam.status === "cancelled" || exam.status === "draft") {
      throw new ExamError(
        "This ranked examination is not available.",
        403,
        "EXAM_UNAVAILABLE"
      );
    }
    if (exam.status === "closed" || exam.status === "published") {
      throw new ExamError(
        "This ranked examination has already closed.",
        403,
        "EXAM_CLOSED"
      );
    }

    // Locate requested sitting window
    let win: StoredExamWindow | null = null;
    if (isDbConfigured()) {
      await connectDB();
      const doc = await ExamWindow.findOne({
        rankedExamId: input.rankedExamId,
        sitting: input.sitting,
      }).lean();
      if (doc) win = mapMongoWindow(doc as unknown as Record<string, unknown>);
    } else {
      const store = readDevStore();
      win =
        store.windows.find(
          (w) =>
            w.rankedExamId === input.rankedExamId &&
            w.sitting === input.sitting
        ) ?? null;
    }

    if (!win || win.status === "cancelled") {
      throw new ExamError(
        "Selected sitting is not available.",
        404,
        "WINDOW_UNAVAILABLE"
      );
    }

    // Check existing official attempt for this user & ranked exam across BOTH sittings
    let existingOfficial: StoredExamAttempt | null = null;
    if (isDbConfigured()) {
      await connectDB();
      const doc = await ExamAttempt.findOne({
        rankedExamId: input.rankedExamId,
        userId: input.userId,
        isOfficial: true,
      }).lean();
      if (doc) {
        existingOfficial = mapMongoAttempt(
          doc as unknown as Record<string, unknown>
        );
      }
    } else {
      const store = readDevStore();
      existingOfficial =
        store.attempts.find(
          (a) =>
            a.rankedExamId === input.rankedExamId &&
            a.userId === input.userId &&
            a.isOfficial
        ) ?? null;
    }

    if (existingOfficial) {
      // Cannot switch sittings or take both morning & evening
      if (existingOfficial.sitting !== input.sitting) {
        throw new ExamError(
          `You are already locked to the ${existingOfficial.sitting} sitting for this examination.`,
          409,
          "SITTING_LOCKED"
        );
      }

      if (existingOfficial.status === "cancelled") {
        throw new ExamError(
          "You ended and cancelled your official attempt for this ranked examination and cannot retake it.",
          403,
          "ATTEMPT_CANCELLED"
        );
      }

      if (existingOfficial.status !== "in_progress") {
        throw new ExamError(
          "You have already completed your official attempt for this ranked examination.",
          409,
          "ALREADY_COMPLETED"
        );
      }

      const deadlineMs = new Date(existingOfficial.deadlineAt).getTime();
      if (nowMs >= deadlineMs) {
        await finalizeAttemptInternal(existingOfficial, "auto_submitted", nowMs);
        throw new ExamError(
          "Your attempt deadline has expired and was automatically submitted.",
          409,
          "ATTEMPT_EXPIRED"
        );
      }

      // Single active session check: if caller passes a different session token, reject
      if (
        input.sessionToken &&
        input.sessionToken !== existingOfficial.activeSessionToken
      ) {
        throw new ExamError(
          "Another active examination session is already open for this attempt.",
          409,
          "SESSION_CONFLICT"
        );
      }

      const questions = (await getQuestionsByHashes(
        existingOfficial.questionHashes,
        false
      )) as ClientQuestion[];

      return {
        attempt: existingOfficial,
        questions,
        remainingSeconds: Math.max(
          0,
          Math.ceil((deadlineMs - nowMs) / 1000)
        ),
        resumed: true,
      };
    }

    // Validate window open/latestStart/close bounds for a NEW attempt
    const opensMs = new Date(win.opensAt).getTime();
    const latestStartMs = new Date(win.latestStartAt).getTime();
    const closesMs = new Date(win.closesAt).getTime();

    if (nowMs < opensMs) {
      throw new ExamError(
        "This examination sitting has not opened yet.",
        403,
        "BEFORE_OPEN_TIME"
      );
    }
    if (nowMs > latestStartMs) {
      throw new ExamError(
        "The latest permitted start time for this sitting has passed.",
        403,
        "AFTER_LATEST_START"
      );
    }
    if (nowMs >= closesMs || win.status === "closed") {
      throw new ExamError(
        "This examination sitting is closed.",
        403,
        "WINDOW_CLOSED"
      );
    }

    // Resolve subjects & question hashes (open-pool full mocks enforce English + 3 locked at start)
    let attemptSubjects = exam.subjects;
    let attemptQuestionHashes = exam.questionHashes;

    if (exam.category === "full_mock" && exam.subjects.length > 4) {
      const requested = Array.isArray(input.selectedSubjects)
        ? [...new Set(input.selectedSubjects.map((s) => s.trim()).filter(Boolean))]
        : [];

      if (requested.length !== 4) {
        throw new ExamError(
          "Select exactly 4 subjects (Use of English + 3 other subjects) to start this ranked competition.",
          400,
          "INVALID_SUBJECT_COUNT"
        );
      }
      if (!requested.includes("English")) {
        throw new ExamError(
          "English is compulsory for ranked Full Mock competitions.",
          400,
          "ENGLISH_REQUIRED"
        );
      }
      const allowedSet = new Set(exam.subjects);
      const invalid = requested.filter((s) => !allowedSet.has(s));
      if (invalid.length > 0) {
        throw new ExamError(
          `Subject(s) not available in this competition: ${invalid.join(", ")}.`,
          400,
          "INVALID_SUBJECT_CHOICE"
        );
      }

      const selectedSet = new Set(requested);
      const poolQuestions = (await getQuestionsByHashes(
        exam.questionHashes,
        false
      )) as ClientQuestion[];
      const filteredHashes = poolQuestions
        .filter((q) => selectedSet.has(q.subject))
        .map((q) => q.sourceHash);

      if (filteredHashes.length === 0) {
        throw new ExamError(
          "No questions available for the selected subjects.",
          400,
          "NO_QUESTIONS_FOR_SUBJECTS"
        );
      }

      attemptSubjects = [
        "English",
        ...requested.filter((s) => s !== "English"),
      ];
      attemptQuestionHashes = filteredHashes;
    }

    // Effective deadline is the earlier of (now + duration) and window.closesAt
    const effectiveDeadlineMs = Math.min(
      nowMs + exam.durationMinutes * 60 * 1000,
      closesMs
    );
    const shuffledHashes = shuffleArray(attemptQuestionHashes);
    const sessionToken = crypto.randomBytes(20).toString("hex");

    let created: StoredExamAttempt;
    if (isDbConfigured()) {
      await connectDB();
      try {
        const doc = await ExamAttempt.create({
          userId: input.userId,
          mode: "ranked",
          category: exam.category,
          field: null,
          subjects: attemptSubjects,
          rankedExamId: exam.id,
          windowId: win.id,
          sitting: input.sitting,
          isOfficial: true,
          activeSessionToken: sessionToken,
          questionHashes: shuffledHashes,
          answers: {},
          startedAt: new Date(nowMs),
          deadlineAt: new Date(effectiveDeadlineMs),
          submittedAt: null,
          status: "in_progress",
          score: 0,
          maxScore: exam.totalMarks,
          percentage: 0,
          timeTakenSeconds: 0,
          subjectBreakdown: [],
          rankingEligible: exam.rankingEligible,
          invalidation: null,
          tabSwitchCount: 0,
          flaggedReason: null,
        });
        created = mapMongoAttempt(doc.toObject() as unknown as Record<string, unknown>);
      } catch (err) {
        // Unique index guard against cross-instance race condition
        if (
          err &&
          typeof err === "object" &&
          "code" in err &&
          (err as { code?: number }).code === 11000
        ) {
          throw new ExamError(
            "An official attempt for this ranked examination already exists.",
            409,
            "DUPLICATE_OFFICIAL_ATTEMPT"
          );
        }
        throw err;
      }
    } else {
      const store = readDevStore();
      created = {
        id: crypto.randomUUID(),
        userId: input.userId,
        mode: "ranked",
        category: exam.category,
        field: null,
        subjects: attemptSubjects,
        rankedExamId: exam.id,
        windowId: win.id,
        sitting: input.sitting,
        isOfficial: true,
        activeSessionToken: sessionToken,
        questionHashes: shuffledHashes,
        answers: {},
        startedAt: new Date(nowMs).toISOString(),
        deadlineAt: new Date(effectiveDeadlineMs).toISOString(),
        submittedAt: null,
        status: "in_progress",
        score: 0,
        maxScore: exam.totalMarks,
        percentage: 0,
        timeTakenSeconds: 0,
        subjectBreakdown: [],
        rankingEligible: exam.rankingEligible,
        invalidation: null,
        tabSwitchCount: 0,
        flaggedReason: null,
        createdAt: new Date(nowMs).toISOString(),
      };
      store.attempts.push(created);
      writeDevStore(store);
    }

    const questions = (await getQuestionsByHashes(
      created.questionHashes,
      false
    )) as ClientQuestion[];

    return {
      attempt: created,
      questions,
      remainingSeconds: Math.max(
        0,
        Math.ceil((effectiveDeadlineMs - nowMs) / 1000)
      ),
      resumed: false,
    };
  });
}

export async function getAttemptById(
  attemptId: string
): Promise<StoredExamAttempt | null> {
  ensureDevFallbackAllowed();
  if (isDbConfigured()) {
    if (!/^[a-f\d]{24}$/i.test(attemptId)) return null;
    await connectDB();
    const doc = await ExamAttempt.findById(attemptId).lean();
    return doc ? mapMongoAttempt(doc as unknown as Record<string, unknown>) : null;
  }
  const store = readDevStore();
  return store.attempts.find((a) => a.id === attemptId) ?? null;
}

/**
 * Retrieves an attempt for its owner; auto-submits if the server deadline has passed.
 */
export async function getAttemptStateForUser(input: {
  attemptId: string;
  userId: string;
  nowMs?: number;
}): Promise<{
  attempt: StoredExamAttempt;
  questions: Array<ClientQuestion | ServerGradedQuestion>;
  remainingSeconds: number;
  reviewAllowed: boolean;
}> {
  const nowMs = input.nowMs ?? Date.now();
  let attempt = await getAttemptById(input.attemptId);
  if (!attempt || attempt.userId !== input.userId) {
    throw new ExamError("Attempt not found.", 404, "ATTEMPT_NOT_FOUND");
  }

  const deadlineMs = new Date(attempt.deadlineAt).getTime();
  if (attempt.status === "in_progress" && nowMs >= deadlineMs) {
    attempt = await withLock(`submit:${attempt.id}`, () =>
      finalizeAttemptInternal(attempt!, "auto_submitted", nowMs)
    );
  }

  const reviewAllowed = await canReviewAttempt(attempt);
  const questions = await getQuestionsByHashes(
    attempt.questionHashes,
    reviewAllowed
  );
  const remainingSeconds =
    attempt.status === "in_progress"
      ? Math.max(0, Math.ceil((deadlineMs - nowMs) / 1000))
      : 0;

  return { attempt, questions, remainingSeconds, reviewAllowed };
}

/**
 * Autosaves answers on the server, enforcing ownership, single-session token,
 * and authoritative server deadline (auto-submitting if expired).
 */
export async function autosaveAttemptAnswers(input: {
  attemptId: string;
  userId: string;
  sessionToken: string;
  answers: Record<string, unknown>;
  tabSwitchCount?: number;
  nowMs?: number;
}): Promise<{
  attempt: StoredExamAttempt;
  remainingSeconds: number;
  autoSubmitted: boolean;
}> {
  const nowMs = input.nowMs ?? Date.now();

  return withLock(`attempt:${input.attemptId}`, async () => {
    const attempt = await getAttemptById(input.attemptId);
    if (!attempt || attempt.userId !== input.userId) {
      throw new ExamError("Attempt not found.", 404, "ATTEMPT_NOT_FOUND");
    }
    if (attempt.status !== "in_progress") {
      return { attempt, remainingSeconds: 0, autoSubmitted: false };
    }
    if (attempt.activeSessionToken !== input.sessionToken) {
      throw new ExamError(
        "This session is no longer active because the exam is open in another session.",
        409,
        "SESSION_CONFLICT"
      );
    }

    const allowedHashes = new Set(attempt.questionHashes);
    const mergedAnswers: Record<string, OptionKey> = {
      ...attempt.answers,
      ...sanitizeAnswers(input.answers, allowedHashes),
    };
    const nextTabSwitchCount =
      typeof input.tabSwitchCount === "number" && Number.isFinite(input.tabSwitchCount)
        ? Math.max(
            Number(attempt.tabSwitchCount ?? 0),
            Math.min(999, Math.max(0, Math.floor(input.tabSwitchCount)))
          )
        : Number(attempt.tabSwitchCount ?? 0);

    const deadlineMs = new Date(attempt.deadlineAt).getTime();

    if (isDbConfigured()) {
      await connectDB();
      await ExamAttempt.updateOne(
        { _id: attempt.id, status: "in_progress" },
        { $set: { answers: mergedAnswers, tabSwitchCount: nextTabSwitchCount } }
      );
    } else {
      const store = readDevStore();
      const idx = store.attempts.findIndex((a) => a.id === attempt.id);
      if (idx >= 0) {
        store.attempts[idx].answers = mergedAnswers;
        store.attempts[idx].tabSwitchCount = nextTabSwitchCount;
        writeDevStore(store);
      }
    }

    const updatedAttempt: StoredExamAttempt = {
      ...attempt,
      answers: mergedAnswers,
      tabSwitchCount: nextTabSwitchCount,
    };

    if (nowMs >= deadlineMs) {
      const finalized = await finalizeAttemptInternal(
        updatedAttempt,
        "auto_submitted",
        nowMs
      );
      return { attempt: finalized, remainingSeconds: 0, autoSubmitted: true };
    }

    return {
      attempt: updatedAttempt,
      remainingSeconds: Math.max(0, Math.ceil((deadlineMs - nowMs) / 1000)),
      autoSubmitted: false,
    };
  });
}

/**
 * Idempotently grades and submits an attempt on the server.
 * Double-clicks and simultaneous submissions return the same immutable result.
 */
export async function submitExamAttempt(input: {
  attemptId: string;
  userId: string;
  sessionToken?: string;
  answers?: Record<string, unknown>;
  tabSwitchCount?: number;
  nowMs?: number;
}): Promise<{
  attempt: StoredExamAttempt;
  reviewAllowed: boolean;
}> {
  const nowMs = input.nowMs ?? Date.now();

  return withLock(`attempt:${input.attemptId}`, async () => {
    const attempt = await getAttemptById(input.attemptId);
    if (!attempt || attempt.userId !== input.userId) {
      throw new ExamError("Attempt not found.", 404, "ATTEMPT_NOT_FOUND");
    }

    // Idempotent return if already submitted/auto-submitted/invalidated
    if (attempt.status !== "in_progress") {
      return {
        attempt,
        reviewAllowed: await canReviewAttempt(attempt),
      };
    }

    if (
      input.sessionToken &&
      attempt.activeSessionToken !== input.sessionToken
    ) {
      throw new ExamError(
        "Session conflict: cannot submit from an inactive tab.",
        409,
        "SESSION_CONFLICT"
      );
    }

    const deadlineMs = new Date(attempt.deadlineAt).getTime();
    const isExpired = nowMs >= deadlineMs;

    // Only accept final answers if submitted on or before deadline (within 3s network grace)
    const allowedHashes = new Set(attempt.questionHashes);
    const mergedAnswers: Record<string, OptionKey> =
      input.answers && nowMs <= deadlineMs + 3000
        ? {
            ...attempt.answers,
            ...sanitizeAnswers(input.answers, allowedHashes),
          }
        : attempt.answers;
    const nextTabSwitchCount =
      typeof input.tabSwitchCount === "number" && Number.isFinite(input.tabSwitchCount)
        ? Math.max(
            Number(attempt.tabSwitchCount ?? 0),
            Math.min(999, Math.max(0, Math.floor(input.tabSwitchCount)))
          )
        : Number(attempt.tabSwitchCount ?? 0);

    if (isDbConfigured()) {
      await connectDB();
      await ExamAttempt.updateOne(
        { _id: attempt.id, status: "in_progress" },
        { $set: { answers: mergedAnswers, tabSwitchCount: nextTabSwitchCount } }
      );
    } else {
      const store = readDevStore();
      const idx = store.attempts.findIndex((a) => a.id === attempt.id);
      if (idx >= 0) {
        store.attempts[idx].answers = mergedAnswers;
        store.attempts[idx].tabSwitchCount = nextTabSwitchCount;
        writeDevStore(store);
      }
    }

    const finalized = await finalizeAttemptInternal(
      { ...attempt, answers: mergedAnswers, tabSwitchCount: nextTabSwitchCount },
      isExpired ? "auto_submitted" : "submitted",
      nowMs
    );

    return {
      attempt: finalized,
      reviewAllowed: await canReviewAttempt(finalized),
    };
  });
}

/**
 * Cancels an in-progress exam attempt so it is discarded and does not count
 * toward scores, history, or leaderboards.
 */
export async function cancelExamAttempt(input: {
  attemptId: string;
  userId: string;
  sessionToken?: string;
}): Promise<{ attempt: StoredExamAttempt }> {
  return withLock(`attempt:${input.attemptId}`, async () => {
    const attempt = await getAttemptById(input.attemptId);
    if (!attempt || attempt.userId !== input.userId) {
      throw new ExamError("Attempt not found.", 404, "ATTEMPT_NOT_FOUND");
    }

    if (attempt.mode === "ranked") {
      throw new ExamError(
        "Ranked examination attempts cannot be cancelled. Use Submit Exam to finish.",
        403,
        "RANKED_CANNOT_CANCEL"
      );
    }

    if (attempt.status === "cancelled") {
      return { attempt };
    }

    if (attempt.status !== "in_progress") {
      throw new ExamError(
        "Only an in-progress examination can be cancelled.",
        409,
        "ATTEMPT_ALREADY_FINALIZED"
      );
    }

    if (
      input.sessionToken &&
      attempt.activeSessionToken !== input.sessionToken
    ) {
      throw new ExamError(
        "Session conflict: cannot cancel from an inactive tab.",
        409,
        "SESSION_CONFLICT"
      );
    }

    if (isDbConfigured()) {
      await connectDB();
      const updated = await ExamAttempt.findOneAndUpdate(
        { _id: attempt.id, status: "in_progress" },
        {
          $set: {
            status: "cancelled",
            rankingEligible: false,
            submittedAt: null,
            score: 0,
            percentage: 0,
            subjectBreakdown: [],
          },
        },
        { returnDocument: "after" }
      ).lean();

      if (updated) {
        return {
          attempt: mapMongoAttempt(updated as unknown as Record<string, unknown>),
        };
      }
      const existing = await ExamAttempt.findById(attempt.id).lean();
      if (!existing) throw new ExamError("Attempt not found.", 404);
      return {
        attempt: mapMongoAttempt(existing as unknown as Record<string, unknown>),
      };
    }

    const store = readDevStore();
    const idx = store.attempts.findIndex((a) => a.id === attempt.id);
    if (idx < 0) {
      throw new ExamError("Attempt not found.", 404, "ATTEMPT_NOT_FOUND");
    }
    if (store.attempts[idx].status !== "in_progress") {
      return { attempt: store.attempts[idx] };
    }
    store.attempts[idx] = {
      ...store.attempts[idx],
      status: "cancelled",
      rankingEligible: false,
      submittedAt: null,
      score: 0,
      percentage: 0,
      subjectBreakdown: [],
    };
    writeDevStore(store);
    return { attempt: store.attempts[idx] };
  });
}

export async function listUserAttempts(
  userId: string
): Promise<StoredExamAttempt[]> {
  ensureDevFallbackAllowed();
  const nowMs = Date.now();

  let attempts: StoredExamAttempt[];
  if (isDbConfigured()) {
    await connectDB();
    const docs = await ExamAttempt.find({
      userId,
      status: { $ne: "cancelled" },
    })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    attempts = docs.map((d) =>
      mapMongoAttempt(d as unknown as Record<string, unknown>)
    );
  } else {
    const store = readDevStore();
    attempts = store.attempts
      .filter((a) => a.userId === userId && a.status !== "cancelled")
      .sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
  }

  // Lazily auto-submit any expired in-progress attempts
  const resolved: StoredExamAttempt[] = [];
  for (const a of attempts) {
    if (a.status === "in_progress" && nowMs >= new Date(a.deadlineAt).getTime()) {
      resolved.push(await finalizeAttemptInternal(a, "auto_submitted", nowMs));
    } else {
      resolved.push(a);
    }
  }
  return resolved;
}

/**
 * Checks whether a question belongs to a live, closed, or published ranked
 * examination so admins cannot silently mutate frozen competition questions.
 */
export async function isQuestionLockedByRankedExam(sourceHash: string): Promise<{
  locked: boolean;
  status?: RankedExamStatus;
  examTitle?: string;
}> {
  ensureDevFallbackAllowed();
  const frozenStatuses: RankedExamStatus[] = ["open", "closed", "published"];

  if (isDbConfigured()) {
    await connectDB();
    const doc = await RankedExam.findOne({
      status: { $in: frozenStatuses },
      questionHashes: sourceHash,
    })
      .select("status title")
      .lean();
    if (!doc) return { locked: false };
    return {
      locked: true,
      status: doc.status as RankedExamStatus,
      examTitle: String(doc.title ?? "Ranked Exam"),
    };
  }

  const store = readDevStore();
  const hit = store.rankedExams.find(
    (e) => frozenStatuses.includes(e.status) && e.questionHashes.includes(sourceHash)
  );
  if (!hit) return { locked: false };
  return { locked: true, status: hit.status, examTitle: hit.title };
}

export async function listAllCompletedAttempts(): Promise<StoredExamAttempt[]> {
  ensureDevFallbackAllowed();
  if (isDbConfigured()) {
    await connectDB();
    const docs = await ExamAttempt.find({
      status: { $in: ["submitted", "auto_submitted"] },
      rankingEligible: true,
    }).lean();
    return docs.map((d) =>
      mapMongoAttempt(d as unknown as Record<string, unknown>)
    );
  }
  const store = readDevStore();
  return store.attempts.filter(
    (a) =>
      (a.status === "submitted" || a.status === "auto_submitted") &&
      a.rankingEligible
  );
}

/**
 * Admin-only invalidation of a suspicious attempt. Preserves historical record
 * and writes a mandatory AuditLog entry.
 */
export async function invalidateExamAttempt(input: {
  attemptId: string;
  adminId: string;
  adminRole: string;
  reason: string;
}): Promise<{ attempt: StoredExamAttempt; auditLog: StoredAuditLog }> {
  ensureDevFallbackAllowed();
  if (input.adminRole !== "admin") {
    throw new ExamError(
      "Forbidden: administrator authorization required.",
      403,
      "FORBIDDEN"
    );
  }
  const reason = input.reason.trim();
  if (!reason) {
    throw new ExamError(
      "A mandatory reason is required to invalidate an attempt.",
      400,
      "REASON_REQUIRED"
    );
  }

  const existing = await getAttemptById(input.attemptId);
  if (!existing) {
    throw new ExamError("Attempt not found.", 404, "ATTEMPT_NOT_FOUND");
  }

  const now = new Date();
  const inv: InvalidationMetadata = {
    invalidatedAt: now.toISOString(),
    invalidatedBy: input.adminId,
    reason,
  };

  if (isDbConfigured()) {
    await connectDB();
    const updatedDoc = await ExamAttempt.findByIdAndUpdate(
      input.attemptId,
      {
        $set: {
          status: "invalidated",
          rankingEligible: false,
          invalidation: {
            invalidatedAt: now,
            invalidatedBy: input.adminId,
            reason,
          },
        },
      },
      { returnDocument: "after" }
    ).lean();
    if (!updatedDoc) throw new ExamError("Attempt not found.", 404);

    const logDoc = await AuditLog.create({
      adminId: input.adminId,
      action: "INVALIDATE_ATTEMPT",
      targetType: "ExamAttempt",
      targetId: input.attemptId,
      reason,
      before: { status: existing.status, rankingEligible: existing.rankingEligible },
      after: { status: "invalidated", rankingEligible: false },
    });

    return {
      attempt: mapMongoAttempt(updatedDoc as unknown as Record<string, unknown>),
      auditLog: {
        id: String(logDoc._id),
        adminId: logDoc.adminId,
        action: logDoc.action,
        targetType: logDoc.targetType,
        targetId: logDoc.targetId,
        reason: logDoc.reason,
        before: logDoc.before,
        after: logDoc.after,
        createdAt: toIso(logDoc.createdAt),
      },
    };
  }

  const store = readDevStore();
  const idx = store.attempts.findIndex((a) => a.id === input.attemptId);
  if (idx < 0) throw new ExamError("Attempt not found.", 404);
  const before = {
    status: store.attempts[idx].status,
    rankingEligible: store.attempts[idx].rankingEligible,
  };
  store.attempts[idx] = {
    ...store.attempts[idx],
    status: "invalidated",
    rankingEligible: false,
    invalidation: inv,
  };

  const auditLog: StoredAuditLog = {
    id: crypto.randomUUID(),
    adminId: input.adminId,
    action: "INVALIDATE_ATTEMPT",
    targetType: "ExamAttempt",
    targetId: input.attemptId,
    reason,
    before,
    after: { status: "invalidated", rankingEligible: false },
    createdAt: now.toISOString(),
  };
  store.auditLogs.push(auditLog);
  writeDevStore(store);

  return { attempt: store.attempts[idx], auditLog };
}

/**
 * Records an immutable administrative audit entry.
 */
export async function appendAuditLog(input: {
  adminId: string;
  action: string;
  targetType: string;
  targetId: string;
  reason: string;
  before?: unknown;
  after?: unknown;
}): Promise<StoredAuditLog> {
  ensureDevFallbackAllowed();
  const now = new Date();

  if (isDbConfigured()) {
    await connectDB();
    const doc = await AuditLog.create({
      adminId: input.adminId,
      action: input.action,
      targetType: input.targetType,
      targetId: input.targetId,
      reason: input.reason,
      before: input.before ?? null,
      after: input.after ?? null,
    });
    return {
      id: String(doc._id),
      adminId: doc.adminId,
      action: doc.action,
      targetType: doc.targetType,
      targetId: doc.targetId,
      reason: doc.reason,
      before: doc.before,
      after: doc.after,
      createdAt: toIso(doc.createdAt),
    };
  }

  const store = readDevStore();
  const entry: StoredAuditLog = {
    id: crypto.randomUUID(),
    adminId: input.adminId,
    action: input.action,
    targetType: input.targetType,
    targetId: input.targetId,
    reason: input.reason,
    before: input.before ?? null,
    after: input.after ?? null,
    createdAt: now.toISOString(),
  };
  store.auditLogs.push(entry);
  writeDevStore(store);
  return entry;
}

/**
 * Lists recent administrative audit log entries (newest first).
 */
export async function listAuditLogs(limit = 100): Promise<StoredAuditLog[]> {
  ensureDevFallbackAllowed();
  if (isDbConfigured()) {
    await connectDB();
    const docs = await AuditLog.find({})
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();
    return docs.map((d) => ({
      id: String(d._id),
      adminId: d.adminId,
      action: d.action,
      targetType: d.targetType,
      targetId: d.targetId,
      reason: d.reason,
      before: d.before,
      after: d.after,
      createdAt: toIso(d.createdAt),
    }));
  }

  const store = readDevStore();
  return [...store.auditLogs]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit);
}

/**
 * Lists all attempts across users for Scrimm Admin inspection & moderation.
 */
export async function listAllAttemptsForAdmin(filters?: {
  status?: AttemptStatus | "all";
  mode?: "mock" | "ranked" | "all";
  rankedExamId?: string | null;
  limit?: number;
}): Promise<StoredExamAttempt[]> {
  ensureDevFallbackAllowed();
  const max = filters?.limit ?? 100;

  if (isDbConfigured()) {
    await connectDB();
    const query: Record<string, unknown> = {};
    if (filters?.status && filters.status !== "all") query.status = filters.status;
    if (filters?.mode && filters.mode !== "all") query.mode = filters.mode;
    if (filters?.rankedExamId) query.rankedExamId = filters.rankedExamId;

    const docs = await ExamAttempt.find(query)
      .sort({ createdAt: -1 })
      .limit(max)
      .lean();
    return docs.map((d) =>
      mapMongoAttempt(d as unknown as Record<string, unknown>)
    );
  }

  const store = readDevStore();
  return store.attempts
    .filter((a) => {
      if (filters?.status && filters.status !== "all" && a.status !== filters.status) {
        return false;
      }
      if (filters?.mode && filters.mode !== "all" && a.mode !== filters.mode) {
        return false;
      }
      if (filters?.rankedExamId && a.rankedExamId !== filters.rankedExamId) {
        return false;
      }
      return true;
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, max);
}
