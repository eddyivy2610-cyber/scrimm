import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { connectDB } from "@/lib/db";
import {
  autosaveAttemptAnswers,
  ExamError,
  getAttemptById,
  submitExamAttempt,
} from "@/lib/exam-store";
import {
  SubmissionJob,
  type SubmissionJobStatus,
} from "@/models/SubmissionJob";

export interface StoredSubmissionJob {
  id: string;
  attemptId: string;
  userId: string;
  rankedExamId: string | null;
  status: SubmissionJobStatus;
  queuedAt: string;
  startedAt: string | null;
  completedAt: string | null;
  attempts: number;
  lastError: string;
}

export interface SubmissionQueueStats {
  queued: number;
  processing: number;
  completed: number;
  failed: number;
  concurrencyLimit: number;
}

function getConcurrencyLimit(): number {
  const raw = Number(process.env.SUBMISSION_QUEUE_CONCURRENCY);
  if (Number.isFinite(raw) && raw >= 1 && raw <= 32) return Math.floor(raw);
  return 4;
}

function isDbConfigured(): boolean {
  return Boolean(process.env.MONGODB_URI && process.env.MONGODB_URI.trim());
}

function getDevQueuePath(): string {
  const override = process.env.SCRIMM_DEV_QUEUE_FILE?.trim();
  if (override) return override;
  return path.resolve(
    /*turbopackIgnore: true*/ process.cwd(),
    ".scrimm-dev",
    "submission-queue.json"
  );
}

function readDevQueue(): StoredSubmissionJob[] {
  const filePath = getDevQueuePath();
  if (!fs.existsSync(/*turbopackIgnore: true*/ filePath)) return [];
  try {
    const parsed = JSON.parse(
      fs.readFileSync(/*turbopackIgnore: true*/ filePath, "utf8")
    );
    return Array.isArray(parsed) ? (parsed as StoredSubmissionJob[]) : [];
  } catch {
    return [];
  }
}

function writeDevQueue(jobs: StoredSubmissionJob[]): void {
  const filePath = getDevQueuePath();
  const dir = path.dirname(filePath);
  if (!fs.existsSync(/*turbopackIgnore: true*/ dir)) {
    fs.mkdirSync(/*turbopackIgnore: true*/ dir, { recursive: true });
  }
  fs.writeFileSync(
    /*turbopackIgnore: true*/ filePath,
    JSON.stringify(jobs, null, 2),
    "utf8"
  );
}

declare global {
  var __scrimmActiveQueueWorkers: number | undefined;
}

/**
 * Enqueues a ranked examination submission idempotently so hundreds of simultaneous
 * window-close submissions are graded at bounded concurrency without overwhelming MongoDB.
 * Captures the authoritative server `queuedAt` timestamp immediately so candidates
 * are never penalized for queue wait time.
 */
export async function enqueueRankedSubmission(input: {
  attemptId: string;
  userId: string;
  sessionToken?: string;
  answers?: Record<string, unknown>;
  tabSwitchCount?: number;
  nowMs?: number;
  autoDrain?: boolean;
}): Promise<{
  job: StoredSubmissionJob;
  alreadyQueued: boolean;
  queuePosition: number;
}> {
  const nowMs = input.nowMs ?? Date.now();
  const attempt = await getAttemptById(input.attemptId);
  if (!attempt || attempt.userId !== input.userId) {
    throw new ExamError("Attempt not found.", 404, "ATTEMPT_NOT_FOUND");
  }

  // Persist any final answers immediately before enqueuing
  if (
    attempt.status === "in_progress" &&
    input.answers &&
    input.sessionToken
  ) {
    await autosaveAttemptAnswers({
      attemptId: input.attemptId,
      userId: input.userId,
      sessionToken: input.sessionToken,
      answers: input.answers,
      tabSwitchCount: input.tabSwitchCount,
      nowMs,
    });
  }

  let job: StoredSubmissionJob;
  let alreadyQueued = false;
  let queuePosition = 1;

  if (isDbConfigured()) {
    await connectDB();
    const existing = await SubmissionJob.findOne({
      attemptId: input.attemptId,
    }).lean();

    if (existing) {
      alreadyQueued = true;
      job = {
        id: String(existing._id),
        attemptId: existing.attemptId,
        userId: existing.userId,
        rankedExamId: existing.rankedExamId ?? null,
        status: existing.status as SubmissionJobStatus,
        queuedAt: new Date(existing.queuedAt).toISOString(),
        startedAt: existing.startedAt
          ? new Date(existing.startedAt).toISOString()
          : null,
        completedAt: existing.completedAt
          ? new Date(existing.completedAt).toISOString()
          : null,
        attempts: existing.attempts ?? 0,
        lastError: existing.lastError ?? "",
      };
    } else {
      const created = await SubmissionJob.create({
        attemptId: input.attemptId,
        userId: input.userId,
        rankedExamId: attempt.rankedExamId ?? null,
        status: attempt.status === "in_progress" ? "queued" : "completed",
        queuedAt: new Date(nowMs),
        completedAt: attempt.status === "in_progress" ? null : new Date(nowMs),
        attempts: 0,
      });
      job = {
        id: String(created._id),
        attemptId: created.attemptId,
        userId: created.userId,
        rankedExamId: created.rankedExamId ?? null,
        status: created.status as SubmissionJobStatus,
        queuedAt: created.queuedAt.toISOString(),
        startedAt: null,
        completedAt: created.completedAt
          ? created.completedAt.toISOString()
          : null,
        attempts: 0,
        lastError: "",
      };
    }

    queuePosition = await SubmissionJob.countDocuments({
      status: { $in: ["queued", "processing"] },
      queuedAt: { $lte: new Date(job.queuedAt) },
    });
  } else {
    const jobs = readDevQueue();
    const existing = jobs.find((j) => j.attemptId === input.attemptId);
    if (existing) {
      alreadyQueued = true;
      job = existing;
    } else {
      job = {
        id: crypto.randomUUID(),
        attemptId: input.attemptId,
        userId: input.userId,
        rankedExamId: attempt.rankedExamId ?? null,
        status: attempt.status === "in_progress" ? "queued" : "completed",
        queuedAt: new Date(nowMs).toISOString(),
        startedAt: null,
        completedAt:
          attempt.status === "in_progress"
            ? null
            : new Date(nowMs).toISOString(),
        attempts: 0,
        lastError: "",
      };
      jobs.push(job);
      writeDevQueue(jobs);
    }

    queuePosition = jobs.filter(
      (j) =>
        (j.status === "queued" || j.status === "processing") &&
        j.queuedAt <= job.queuedAt
    ).length;
  }

  if (input.autoDrain !== false && job.status === "queued") {
    void scheduleQueueDrain();
  }

  return { job, alreadyQueued, queuePosition: Math.max(1, queuePosition) };
}

async function claimNextJob(): Promise<StoredSubmissionJob | null> {
  const now = new Date();

  if (isDbConfigured()) {
    await connectDB();
    const doc = await SubmissionJob.findOneAndUpdate(
      { status: "queued" },
      {
        $set: { status: "processing", startedAt: now },
        $inc: { attempts: 1 },
      },
      { sort: { queuedAt: 1 }, returnDocument: "after" }
    ).lean();
    if (!doc) return null;
    return {
      id: String(doc._id),
      attemptId: doc.attemptId,
      userId: doc.userId,
      rankedExamId: doc.rankedExamId ?? null,
      status: doc.status as SubmissionJobStatus,
      queuedAt: new Date(doc.queuedAt).toISOString(),
      startedAt: doc.startedAt ? new Date(doc.startedAt).toISOString() : null,
      completedAt: doc.completedAt
        ? new Date(doc.completedAt).toISOString()
        : null,
      attempts: doc.attempts ?? 1,
      lastError: doc.lastError ?? "",
    };
  }

  const jobs = readDevQueue();
  const next = jobs
    .filter((j) => j.status === "queued")
    .sort((a, b) => a.queuedAt.localeCompare(b.queuedAt))[0];
  if (!next) return null;

  next.status = "processing";
  next.startedAt = now.toISOString();
  next.attempts += 1;
  writeDevQueue(jobs);
  return { ...next };
}

async function markJobDone(
  jobId: string,
  status: "completed" | "failed",
  errorMessage = ""
): Promise<void> {
  const now = new Date();
  if (isDbConfigured()) {
    await connectDB();
    await SubmissionJob.updateOne(
      { _id: jobId },
      {
        $set: {
          status,
          completedAt: now,
          lastError: errorMessage,
        },
      }
    );
    return;
  }

  const jobs = readDevQueue();
  const idx = jobs.findIndex((j) => j.id === jobId);
  if (idx >= 0) {
    jobs[idx].status = status;
    jobs[idx].completedAt = now.toISOString();
    jobs[idx].lastError = errorMessage;
    writeDevQueue(jobs);
  }
}

/**
 * Processes queued ranked exam submissions in bounded parallel batches.
 */
export async function drainSubmissionQueue(
  maxJobs = 50
): Promise<{ processed: number; failed: number }> {
  const limit = getConcurrencyLimit();
  let processed = 0;
  let failed = 0;

  while (processed + failed < maxJobs) {
    const batch: StoredSubmissionJob[] = [];
    for (let i = 0; i < limit && processed + failed + batch.length < maxJobs; i++) {
      const claimed = await claimNextJob();
      if (!claimed) break;
      batch.push(claimed);
    }
    if (batch.length === 0) break;

    await Promise.all(
      batch.map(async (job) => {
        try {
          await submitExamAttempt({
            attemptId: job.attemptId,
            userId: job.userId,
            nowMs: new Date(job.queuedAt).getTime(),
          });
          await markJobDone(job.id, "completed");
          processed += 1;
        } catch (err) {
          await markJobDone(
            job.id,
            "failed",
            err instanceof Error ? err.message : "Unknown grading error"
          );
          failed += 1;
        }
      })
    );
  }

  return { processed, failed };
}

function scheduleQueueDrain(): void {
  const active = globalThis.__scrimmActiveQueueWorkers ?? 0;
  if (active >= 1) return;
  globalThis.__scrimmActiveQueueWorkers = active + 1;

  setTimeout(() => {
    drainSubmissionQueue()
      .catch(() => {
        // Errors are captured per-job on SubmissionJob.lastError
      })
      .finally(() => {
        globalThis.__scrimmActiveQueueWorkers = Math.max(
          0,
          (globalThis.__scrimmActiveQueueWorkers ?? 1) - 1
        );
      });
  }, 0);
}

export async function getSubmissionQueueStats(): Promise<SubmissionQueueStats> {
  const concurrencyLimit = getConcurrencyLimit();
  if (isDbConfigured()) {
    await connectDB();
    const [queued, processing, completed, failed] = await Promise.all([
      SubmissionJob.countDocuments({ status: "queued" }),
      SubmissionJob.countDocuments({ status: "processing" }),
      SubmissionJob.countDocuments({ status: "completed" }),
      SubmissionJob.countDocuments({ status: "failed" }),
    ]);
    return { queued, processing, completed, failed, concurrencyLimit };
  }

  const jobs = readDevQueue();
  return {
    queued: jobs.filter((j) => j.status === "queued").length,
    processing: jobs.filter((j) => j.status === "processing").length,
    completed: jobs.filter((j) => j.status === "completed").length,
    failed: jobs.filter((j) => j.status === "failed").length,
    concurrencyLimit,
  };
}
