import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  generateCsvTemplate,
  importQuestionsFromCsv,
  readLocalImportedQuestions,
} from "@/lib/csv-importer";
import {
  createRankedExamWithWindows,
  getAttemptById,
  startRankedExamAttempt,
} from "@/lib/exam-store";
import { getPracticeQuestions } from "@/lib/question-bank";
import {
  drainSubmissionQueue,
  enqueueRankedSubmission,
  getSubmissionQueueStats,
} from "@/lib/submission-queue";

const TEST_IMPORTED_BANK = path.join(
  os.tmpdir(),
  `scrimm-test-csv-bank-${process.pid}-${Date.now()}.json`
);
const TEST_EXAM_STORE = path.join(
  os.tmpdir(),
  `scrimm-test-queue-exams-${process.pid}-${Date.now()}.json`
);
const TEST_QUEUE_FILE = path.join(
  os.tmpdir(),
  `scrimm-test-queue-jobs-${process.pid}-${Date.now()}.json`
);

process.env.SCRIMM_LOCAL_IMPORTED_BANK_FILE = TEST_IMPORTED_BANK;
process.env.SCRIMM_DEV_EXAM_STORE_FILE = TEST_EXAM_STORE;
process.env.SCRIMM_DEV_QUEUE_FILE = TEST_QUEUE_FILE;

function cleanup() {
  for (const f of [TEST_IMPORTED_BANK, TEST_EXAM_STORE, TEST_QUEUE_FILE]) {
    if (fs.existsSync(f)) fs.unlinkSync(f);
  }
}

describe("CSV Year-Organized Importer & Ranked Exam Submission Queue", () => {
  beforeEach(() => cleanup());
  afterAll(() => cleanup());

  it("validates CSV dry-run, links shared passages, flags missing answers without inventing, and imports by year", async () => {
    const template = generateCsvTemplate();
    expect(template).toContain("subject,year,question_number");

    const sampleCsv = [
      "subject,year,question_number,topic,difficulty,question_type,passage_id,passage_title,passage_body,instruction,prompt,option_a,option_b,option_c,option_d,correct_option,explanation,image_url",
      'English,2018,1,Comprehension,medium,comprehension,ENG-2018-P1,PASSAGE I,"Our Geography master remained addicted to foreign ideas.",Read carefully,"What point of view did the master advance?",Africans are strong,Only whites are free,God cursed Africans,Nobody was cursed,C,"Paragraph 1 states this explicitly.",',
      'English,2018,2,Comprehension,easy,comprehension,ENG-2018-P1,,,Read carefully,"What figure of speech is rock the boat?",Simile,Metaphor,Personification,Hyperbole,B,"It is an implied comparison.",',
      'English,2017,1,Lexis,hard,objective,,,,,Choose the opposite of *conscientious*.,Industrious,Carefree,Careful,Corrupt,B,"Carefree is opposite to conscientious.",',
      // Invalid row (missing correct_option) -> must be flagged, NEVER invented
      'English,2017,2,Lexis,medium,objective,,,,,Missing answer key test,OptA,OptB,OptC,OptD,,,',
    ].join("\n");

    const preview = await importQuestionsFromCsv({
      csvText: sampleCsv,
      adminId: "admin-1",
      dryRun: true,
    });
    expect(preview.totalRows).toBe(4);
    expect(preview.validCount).toBe(3);
    expect(preview.passagesCount).toBe(1);
    expect(preview.byYear).toEqual({ "2018": 2, "2017": 1 });
    expect(preview.issues.some((i) => i.row === 5 && i.severity === "error")).toBe(true);
    expect(readLocalImportedQuestions()).toHaveLength(0);

    const committed = await importQuestionsFromCsv({
      csvText: sampleCsv,
      adminId: "admin-1",
      dryRun: false,
    });
    expect(committed.inserted).toBe(3);
    expect(committed.updated).toBe(0);

    const stored = readLocalImportedQuestions();
    expect(stored).toHaveLength(3);
    // Second 2018 comprehension question inherited passageBody from ENG-2018-P1
    const q2 = stored.find((q) => q.sourceId === "ENG-2018-Q2");
    expect(q2?.passageBody).toContain("Geography master");
  });

  it("idempotently queues ranked exam submissions and drains them at bounded concurrency preserving queuedAt timestamp", async () => {
    const { questions } = await getPracticeQuestions({ subject: "Mathematics" });
    const hashes = questions.slice(0, 3).map((q) => q.sourceHash);
    const openMs = new Date("2026-12-23T08:00:00.000Z").getTime();

    const { exam } = await createRankedExamWithWindows({
      adminId: "admin-1",
      title: "Queued Ranked Exam",
      category: "subject",
      subject: "Mathematics",
      subjects: ["Mathematics"],
      questionHashes: hashes,
      durationMinutes: 60,
      status: "open",
      windows: [
        {
          sitting: "morning",
          opensAt: "2026-12-23T08:00:00.000Z",
          latestStartAt: "2026-12-23T09:00:00.000Z",
          closesAt: "2026-12-23T10:00:00.000Z",
          status: "open",
        },
      ],
    });

    const start1 = await startRankedExamAttempt({
      userId: "student-q1",
      rankedExamId: exam.id,
      sitting: "morning",
      nowMs: openMs + 60_000,
    });
    const start2 = await startRankedExamAttempt({
      userId: "student-q2",
      rankedExamId: exam.id,
      sitting: "morning",
      nowMs: openMs + 120_000,
    });

    const submitTime1 = openMs + 660_000; // 10 minutes after start1
    const submitTime2 = openMs + 720_000;

    // Enqueue without autoDrain so we can verify queue state & idempotency deterministically
    const q1First = await enqueueRankedSubmission({
      attemptId: start1.attempt.id,
      userId: "student-q1",
      sessionToken: start1.attempt.activeSessionToken,
      answers: { [hashes[0]]: "A" },
      nowMs: submitTime1,
      autoDrain: false,
    });
    const q1Dup = await enqueueRankedSubmission({
      attemptId: start1.attempt.id,
      userId: "student-q1",
      nowMs: submitTime1 + 5000,
      autoDrain: false,
    });
    expect(q1Dup.alreadyQueued).toBe(true);
    expect(q1Dup.job.id).toBe(q1First.job.id);

    const q2 = await enqueueRankedSubmission({
      attemptId: start2.attempt.id,
      userId: "student-q2",
      sessionToken: start2.attempt.activeSessionToken,
      answers: { [hashes[0]]: "B" },
      nowMs: submitTime2,
      autoDrain: false,
    });
    expect(q2.queuePosition).toBe(2);

    const statsBefore = await getSubmissionQueueStats();
    expect(statsBefore.queued).toBe(2);

    const drained = await drainSubmissionQueue(10);
    expect(drained.processed).toBe(2);
    expect(drained.failed).toBe(0);

    const statsAfter = await getSubmissionQueueStats();
    expect(statsAfter.queued).toBe(0);
    expect(statsAfter.completed).toBe(2);

    // Authoritative timeTakenSeconds uses queuedAt (600s), not delayed drain time
    const graded1 = await getAttemptById(start1.attempt.id);
    expect(graded1?.status).toBe("submitted");
    expect(graded1?.timeTakenSeconds).toBe(600);
  });
});
