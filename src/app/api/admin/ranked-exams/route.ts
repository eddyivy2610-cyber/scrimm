import { connection } from "next/server";
import { requireAdmin } from "@/lib/auth-guard";
import {
  appendAuditLog,
  createRankedExamWithWindows,
  ExamError,
  listAllAttemptsForAdmin,
  listRankedExamsWithWindows,
} from "@/lib/exam-store";
import { getPracticeQuestions } from "@/lib/question-bank";
import { assertSameOrigin, noStoreJson } from "@/lib/security";
import type { SittingType } from "@/models/ExamWindow";
import type { ExamCategory, RankedExamStatus } from "@/models/RankedExam";

export async function GET() {
  await connection();
  const auth = await requireAdmin();
  if (auth.response) return auth.response;

  const [examsWithWindows, attempts] = await Promise.all([
    listRankedExamsWithWindows(),
    listAllAttemptsForAdmin({ mode: "ranked", limit: 1000 }),
  ]);

  const statsByExam = new Map<
    string,
    {
      total: number;
      inProgress: number;
      submitted: number;
      autoSubmitted: number;
      invalidated: number;
    }
  >();

  for (const a of attempts) {
    if (!a.rankedExamId) continue;
    const current = statsByExam.get(a.rankedExamId) ?? {
      total: 0,
      inProgress: 0,
      submitted: 0,
      autoSubmitted: 0,
      invalidated: 0,
    };
    current.total += 1;
    if (a.status === "in_progress") current.inProgress += 1;
    else if (a.status === "submitted") current.submitted += 1;
    else if (a.status === "auto_submitted") current.autoSubmitted += 1;
    else if (a.status === "invalidated") current.invalidated += 1;
    statsByExam.set(a.rankedExamId, current);
  }

  return noStoreJson({
    exams: examsWithWindows.map(({ exam, windows }) => ({
      ...exam,
      windows,
      stats: statsByExam.get(exam.id) ?? {
        total: 0,
        inProgress: 0,
        submitted: 0,
        autoSubmitted: 0,
        invalidated: 0,
      },
    })),
  });
}

export async function POST(request: Request) {
  const csrfError = assertSameOrigin(request);
  if (csrfError) return csrfError;

  const auth = await requireAdmin();
  if (auth.response) return auth.response;

  let body: {
    title?: string;
    description?: string;
    category?: ExamCategory;
    subject?: string | null;
    subjects?: string[];
    questionCount?: number;
    questionHashes?: string[];
    durationMinutes?: number;
    weekKey?: string;
    status?: RankedExamStatus;
    windows?: Array<{
      sitting: SittingType;
      opensAt: string;
      latestStartAt: string;
      closesAt: string;
    }>;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return noStoreJson({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const category: ExamCategory =
    body.category === "subject" ? "subject" : "full_mock";
  const subjects =
    Array.isArray(body.subjects) && body.subjects.length > 0
      ? body.subjects.map((s) => s.trim()).filter(Boolean)
      : category === "subject" && body.subject
        ? [body.subject.trim()]
        : ["English", "Mathematics", "Physics", "Chemistry"];

  const durationMinutes = Math.max(
    5,
    Math.min(240, Number(body.durationMinutes) || (category === "full_mock" ? 120 : 60))
  );

  let questionHashes = Array.isArray(body.questionHashes)
    ? body.questionHashes.filter((h) => typeof h === "string" && h.trim())
    : [];

  if (questionHashes.length === 0) {
    const desiredCount = Math.max(
      5,
      Math.min(180, Number(body.questionCount) || (category === "full_mock" ? 40 : 20))
    );

    // Collect hashes already used in prior ranked exams so fresh questions are prioritized
    const priorExams = await listRankedExamsWithWindows();
    const recentlyUsed = new Set<string>();
    for (const { exam } of priorExams) {
      if (exam.status !== "cancelled") {
        for (const h of exam.questionHashes) recentlyUsed.add(h);
      }
    }

    const shuffle = <T,>(arr: T[]): T[] => {
      const copy = [...arr];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    };

    // Stratify across random years & prefer unused questions to avoid repeats and smooth difficulty
    const pickMixedForSubject = (
      pool: Array<{ sourceHash: string; year: number }>,
      count: number
    ): string[] => {
      const fresh = pool.filter((q) => !recentlyUsed.has(q.sourceHash));
      const reused = pool.filter((q) => recentlyUsed.has(q.sourceHash));

      const takeRoundRobinByYear = (
        items: Array<{ sourceHash: string; year: number }>,
        limit: number
      ): string[] => {
        const byYear = new Map<number, string[]>();
        for (const item of shuffle(items)) {
          const list = byYear.get(item.year) ?? [];
          list.push(item.sourceHash);
          byYear.set(item.year, list);
        }
        const yearQueues = shuffle(Array.from(byYear.values()));
        const out: string[] = [];
        while (out.length < limit && yearQueues.some((q) => q.length > 0)) {
          for (const queue of yearQueues) {
            if (out.length >= limit) break;
            const next = queue.shift();
            if (next) out.push(next);
          }
        }
        return out;
      };

      const selected = takeRoundRobinByYear(fresh, count);
      if (selected.length < count && reused.length > 0) {
        selected.push(...takeRoundRobinByYear(reused, count - selected.length));
      }
      return selected;
    };

    const perSubj = Math.max(1, Math.ceil(desiredCount / subjects.length));
    const picked: string[] = [];
    for (const subj of subjects) {
      const res = await getPracticeQuestions({ subject: subj });
      picked.push(...pickMixedForSubject(res.questions, perSubj));
    }
    questionHashes = picked.slice(0, desiredCount);
  }

  const windows = Array.isArray(body.windows) ? body.windows : [];
  if (windows.length === 0) {
    return noStoreJson(
      { error: "At least one sitting window (morning or evening) is required." },
      { status: 400 }
    );
  }

  try {
    const created = await createRankedExamWithWindows({
      adminId: auth.user.id,
      title: String(body.title ?? "").trim(),
      description: String(body.description ?? "").trim(),
      category,
      subject: category === "subject" ? subjects[0] ?? null : null,
      subjects,
      questionHashes,
      durationMinutes,
      weekKey: body.weekKey ?? "",
      status: body.status ?? "scheduled",
      windows: windows.map((w) => ({
        sitting: w.sitting,
        opensAt: w.opensAt,
        latestStartAt: w.latestStartAt,
        closesAt: w.closesAt,
        status: body.status === "open" ? "open" : "scheduled",
      })),
    });

    await appendAuditLog({
      adminId: auth.user.id,
      action: "CREATE_RANKED_EXAM",
      targetType: "RankedExam",
      targetId: created.exam.id,
      reason: `Created ranked exam "${created.exam.title}"`,
      after: {
        category: created.exam.category,
        subjects: created.exam.subjects,
        totalQuestions: created.exam.totalQuestions,
        durationMinutes: created.exam.durationMinutes,
        status: created.exam.status,
      },
    });

    return noStoreJson(created, { status: 201 });
  } catch (err) {
    if (err instanceof ExamError) {
      return noStoreJson(
        { error: err.message, code: err.code },
        { status: err.status }
      );
    }
    return noStoreJson(
      { error: "Failed to create ranked examination." },
      { status: 500 }
    );
  }
}
