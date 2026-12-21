import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  listQuestionFlags,
  parseAiSuggestedOption,
  prepareAiExplanationStream,
  prepareFollowUpStream,
  prepareTopicLessonStream,
  verifyExplainAccess,
} from "@/lib/ai-explain";
import {
  buildLayeredExplainPrompt,
  detectTutorQuestionType,
  resolveSubjectAgentConfig,
} from "@/lib/ai-tutor-config";
import {
  createRankedExamWithWindows,
  startMockExamAttempt,
  startRankedExamAttempt,
  submitExamAttempt,
  updateRankedExamStatus,
} from "@/lib/exam-store";
import { getPracticeQuestions } from "@/lib/question-bank";
import { checkRateLimit } from "@/lib/rate-limit";

const TEST_EXAM_STORE = path.join(
  os.tmpdir(),
  `scrimm-test-ai-exams-${process.pid}-${Date.now()}.json`
);
const TEST_AI_STORE = path.join(
  os.tmpdir(),
  `scrimm-test-ai-cache-${process.pid}-${Date.now()}.json`
);

process.env.SCRIMM_DEV_EXAM_STORE_FILE = TEST_EXAM_STORE;
process.env.SCRIMM_DEV_AI_STORE_FILE = TEST_AI_STORE;

function cleanup() {
  if (fs.existsSync(TEST_EXAM_STORE)) fs.unlinkSync(TEST_EXAM_STORE);
  if (fs.existsSync(TEST_AI_STORE)) fs.unlinkSync(TEST_AI_STORE);
}

async function readStreamToString(stream: ReadableStream<Uint8Array>): Promise<string> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let out = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    out += decoder.decode(value, { stream: true });
  }
  return out;
}

describe("Phase 4: Live Streaming AI Explanations, Caching, Rate Limits & Disagreement Flagging", () => {
  beforeEach(() => {
    cleanup();
  });

  afterAll(() => {
    cleanup();
  });

  it("parses and strips the trailing FINAL_OPTION tag cleanly", () => {
    const parsed = parseAiSuggestedOption(
      "Step 1: Solve $2x + 3 = 11$.\nStep 2: $x = 4$.\nFINAL_OPTION: C"
    );
    expect(parsed.suggestedOption).toBe("C");
    expect(parsed.cleanText).toBe("Step 1: Solve $2x + 3 = 11$.\nStep 2: $x = 4$.");
  });

  it("strictly blocks AI explanations during mocks, active attempts, open ranked exams, and reserved questions", async () => {
    const { questions } = await getPracticeQuestions({ subject: "Mathematics" });
    const sampleHashes = questions.slice(0, 3).map((q) => q.sourceHash);
    const otherHash = questions[4].sourceHash;

    // 1. Blocked in mock context
    await expect(
      verifyExplainAccess({
        userId: "u-1",
        sourceHash: otherHash,
        context: "mock",
      })
    ).rejects.toMatchObject({ status: 403, code: "AI_DISABLED_IN_MOCK" });

    // 2. Blocked while a mock attempt is in_progress, unlocked after submission
    const nowMs = new Date("2026-12-20T09:00:00.000Z").getTime();
    const mock = await startMockExamAttempt({
      userId: "u-1",
      field: "science",
      subjects: ["English", "Mathematics"],
      nowMs,
    });
    const mockMathQ = mock.questions.find((q) =>
      q.subject.toLowerCase().includes("math")
    )!;
    const mockEnglishQ = mock.questions.find(
      (q) => !q.subject.toLowerCase().includes("math")
    )!;
    const mockHash = mockMathQ.sourceHash;

    await expect(
      verifyExplainAccess({
        userId: "u-1",
        sourceHash: mockHash,
        context: "review",
        attemptId: mock.attempt.id,
      })
    ).rejects.toMatchObject({ status: 403, code: "AI_DISABLED_IN_PROGRESS" });

    await submitExamAttempt({
      attemptId: mock.attempt.id,
      userId: "u-1",
      nowMs: nowMs + 60_000,
    });
    const unlockedMockQ = await verifyExplainAccess({
      userId: "u-1",
      sourceHash: mockHash,
      context: "review",
      attemptId: mock.attempt.id,
    });
    expect(unlockedMockQ.sourceHash).toBe(mockHash);

    // Non-Mathematics subjects (e.g. English) are also supported via the 4-layer question-type-aware tutor
    const unlockedEnglishQ = await verifyExplainAccess({
      userId: "u-1",
      sourceHash: mockEnglishQ.sourceHash,
      context: "review",
      attemptId: mock.attempt.id,
    });
    expect(unlockedEnglishQ.sourceHash).toBe(mockEnglishQ.sourceHash);

    // 3. Blocked for open ranked exam questions (both in practice and even after student submits, until exam closes)
    const { exam } = await createRankedExamWithWindows({
      adminId: "admin-1",
      title: "Ranked Math",
      category: "subject",
      subject: "Mathematics",
      subjects: ["Mathematics"],
      questionHashes: sampleHashes,
      durationMinutes: 30,
      status: "open",
      windows: [
        {
          sitting: "morning",
          opensAt: "2026-12-20T08:00:00.000Z",
          latestStartAt: "2026-12-20T09:30:00.000Z",
          closesAt: "2026-12-20T10:30:00.000Z",
          status: "open",
        },
      ],
    });

    await expect(
      verifyExplainAccess({
        userId: "u-2",
        sourceHash: sampleHashes[0],
        context: "practice",
      })
    ).rejects.toMatchObject({ status: 403, code: "QUESTION_RESERVED" });

    const ranked = await startRankedExamAttempt({
      userId: "u-2",
      rankedExamId: exam.id,
      sitting: "morning",
      nowMs,
    });
    await submitExamAttempt({
      attemptId: ranked.attempt.id,
      userId: "u-2",
      nowMs: nowMs + 300_000,
    });

    // Still locked while ranked exam is open
    await expect(
      verifyExplainAccess({
        userId: "u-2",
        sourceHash: sampleHashes[0],
        context: "review",
        attemptId: ranked.attempt.id,
      })
    ).rejects.toMatchObject({ status: 403, code: "AI_REVIEW_LOCKED" });

    // Unlocks once admin closes the ranked exam
    await updateRankedExamStatus(exam.id, "closed");
    const unlockedRankedQ = await verifyExplainAccess({
      userId: "u-2",
      sourceHash: sampleHashes[0],
      context: "review",
      attemptId: ranked.attempt.id,
    });
    expect(unlockedRankedQ.sourceHash).toBe(sampleHashes[0]);
  });

  it("streams live, caches per question so provider is called once, and flags AI disagreements for admin review", async () => {
    const { questions } = await getPracticeQuestions({ subject: "Mathematics" });
    const q = await verifyExplainAccess({
      userId: "u-cache",
      sourceHash: questions[0].sourceHash,
      context: "practice",
    });

    // Pick an option deliberately different from the stored correctOption to test disagreement flagging
    const disagreeOption = q.correctOption === "A" ? "B" : "A";

    const providerSpy = vi.fn(async function* () {
      yield "Step 1: Analyzing the problem carefully.\n";
      yield "Step 2: Computing the result.\n";
      yield `FINAL_OPTION: ${disagreeOption}`;
    });

    // First call: cache MISS -> streams live, caches, and flags disagreement
    const first = await prepareAiExplanationStream({
      question: q,
      providerStreamFn: providerSpy,
    });
    expect(first.cacheHit).toBe(false);
    const firstText = await readStreamToString(first.stream);
    expect(providerSpy).toHaveBeenCalledTimes(1);
    expect(firstText).toContain("Step 1: Analyzing the problem carefully.");
    expect(firstText).toContain("flagged for admin review");
    expect(firstText).not.toContain("FINAL_OPTION:");

    // Verify QuestionFlag was created without modifying stored correctOption
    const flags = await listQuestionFlags("open");
    expect(flags).toHaveLength(1);
    expect(flags[0].sourceHash).toBe(q.sourceHash);
    expect(flags[0].storedOption).toBe(q.correctOption);
    expect(flags[0].aiSuggestedOption).toBe(disagreeOption);

    // Second call: cache HIT -> does NOT call provider again
    const second = await prepareAiExplanationStream({
      question: q,
      providerStreamFn: providerSpy,
    });
    expect(second.cacheHit).toBe(true);
    expect(second.disagreesWithStored).toBe(true);
    const secondText = await readStreamToString(second.stream);
    expect(providerSpy).toHaveBeenCalledTimes(1);
    expect(secondText).toContain("Step 1: Analyzing the problem carefully.");
  });

  it("enforces per-user rate limiting for AI explanations", async () => {
    const key = `ai:explain:test-user-${Date.now()}`;
    const r1 = await checkRateLimit(key, { limit: 2, windowMs: 60_000 });
    const r2 = await checkRateLimit(key, { limit: 2, windowMs: 60_000 });
    const r3 = await checkRateLimit(key, { limit: 2, windowMs: 60_000 });

    expect(r1.allowed).toBe(true);
    expect(r2.allowed).toBe(true);
    expect(r3.allowed).toBe(false);
    expect(r3.retryAfterSeconds).toBeGreaterThan(0);
  });

  it("blocks topic mini-lessons during active mocks and streams tailored revision after submission", async () => {
    const started = await startMockExamAttempt({
      userId: "student-lesson-1",
      field: "science",
      subjects: ["English", "Mathematics"],
    });
    const firstQ = started.questions[0];
    const topic = firstQ.topic?.trim() || "General";

    // Must block while attempt is still in progress
    await expect(
      prepareTopicLessonStream({
        userId: "student-lesson-1",
        attemptId: started.attempt.id,
        subject: firstQ.subject,
        topic,
      })
    ).rejects.toThrow(/active examination/i);

    // Submit empty answers (all questions missed)
    await submitExamAttempt({
      attemptId: started.attempt.id,
      userId: "student-lesson-1",
      answers: {},
    });

    const prepared = await prepareTopicLessonStream({
      userId: "student-lesson-1",
      attemptId: started.attempt.id,
      subject: firstQ.subject,
      topic,
    });

    expect(prepared.missedCount).toBeGreaterThan(0);
    const reader = prepared.stream.getReader();
    const decoder = new TextDecoder();
    let text = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      text += decoder.decode(value, { stream: true });
    }
    expect(text).toContain(firstQ.subject);
    expect(text).toContain(topic);
  });

  it("isolates cache per user, supports simplify mode, and caps follow-up chat at 3 messages", async () => {
    const { questions } = await getPracticeQuestions({ subject: "Mathematics" });
    const q = await verifyExplainAccess({
      userId: "u-a",
      sourceHash: questions[0].sourceHash,
      context: "practice",
    });

    const spy = vi.fn(async function* () {
      yield "Step 1: Working it out clearly.";
    });

    // User A generates standard explanation
    const runA = await prepareAiExplanationStream({
      question: q,
      userId: "u-a",
      providerStreamFn: spy,
    });
    await readStreamToString(runA.stream);
    expect(runA.cacheHit).toBe(false);
    expect(spy).toHaveBeenCalledTimes(1);

    // User B must NOT receive User A's cached explanation
    const runB = await prepareAiExplanationStream({
      question: q,
      userId: "u-b",
      providerStreamFn: spy,
    });
    await readStreamToString(runB.stream);
    expect(runB.cacheHit).toBe(false);
    expect(spy).toHaveBeenCalledTimes(2);

    // User A clicking "Simplify more" triggers a fresh simplified run
    const runASimple = await prepareAiExplanationStream({
      question: q,
      userId: "u-a",
      mode: "simplify",
      providerStreamFn: spy,
    });
    await readStreamToString(runASimple.stream);
    expect(runASimple.cacheHit).toBe(false);
    expect(spy).toHaveBeenCalledTimes(3);

    // Follow-up chat succeeds within 3 user turns and blocks on the 4th
    const okFollowUp = await prepareFollowUpStream({
      question: q,
      history: [
        { role: "user", content: "Why did we factor?" },
        { role: "assistant", content: "To find the roots cleanly." },
      ],
      message: "Can you check step 2?",
    });
    const followUpText = await readStreamToString(okFollowUp.stream);
    expect(followUpText.length).toBeGreaterThan(10);

    await expect(
      prepareFollowUpStream({
        question: q,
        history: [
          { role: "user", content: "Q1" },
          { role: "assistant", content: "A1" },
          { role: "user", content: "Q2" },
          { role: "assistant", content: "A2" },
          { role: "user", content: "Q3" },
          { role: "assistant", content: "A3" },
        ],
        message: "Fourth question should be blocked",
      })
    ).rejects.toMatchObject({ status: 400, code: "FOLLOWUP_LIMIT_REACHED" });
  });

  it("composes the 4-layer question-type-aware tutor config across subjects", async () => {
    const mathCfg = resolveSubjectAgentConfig("Mathematics");
    expect(mathCfg).toEqual({
      profile: "mathematics",
      temperature: 0.1,
      preferStrongerModel: true,
    });
    expect(resolveSubjectAgentConfig("Physics").temperature).toBe(0.1);
    expect(resolveSubjectAgentConfig("Chemistry").preferStrongerModel).toBe(true);
    expect(resolveSubjectAgentConfig("Biology").temperature).toBe(0.2);
    expect(resolveSubjectAgentConfig("English").preferStrongerModel).toBe(false);

    const baseQ = {
      sourceHash: "h-1",
      subject: "English",
      year: 2018,
      topic: "Comprehension",
      questionType: "comprehension" as const,
      passageBody: "A short comprehension passage.",
      instruction: "Read the passage.",
      prompt: "What is the main idea?",
      imageUrl: null,
      options: { A: "One", B: "Two", C: "Three", D: "Four" },
      correctOption: "A" as const,
      explanation: "",
    };

    expect(detectTutorQuestionType(baseQ)).toBe("comprehension");
    expect(
      detectTutorQuestionType({
        ...baseQ,
        subject: "Physics",
        questionType: "objective",
        passageBody: undefined,
        imageUrl: "/images/physics/2014/2014-5.png",
      })
    ).toBe("diagram");
    expect(
      detectTutorQuestionType({
        ...baseQ,
        subject: "Biology",
        questionType: "objective",
        passageBody: undefined,
      })
    ).toBe("theoretical");

    const simplified = buildLayeredExplainPrompt({
      question: {
        ...baseQ,
        subject: "Chemistry",
        questionType: "objective",
        passageBody: undefined,
        prompt: "Calculate the mass of 2 moles of NaCl.",
      },
      mode: "simplify",
    });
    expect(simplified.questionType).toBe("calculation");
    expect(simplified.system).toContain("SUBJECT INSTRUCTIONS (CHEMISTRY)");
    expect(simplified.system).toContain("VERIFICATION RULES:");
    expect(simplified.system).toContain("SIMPLIFY MORE");
  });
});
