import type { ServerGradedQuestion } from "@/lib/question-bank";
import { OPTION_KEYS, type OptionKey } from "@/models/Question";

export type TutorSubjectProfile =
  | "mathematics"
  | "physics"
  | "chemistry"
  | "biology"
  | "english"
  | "theoretical";

export type TutorQuestionType =
  | "comprehension"
  | "diagram"
  | "calculation"
  | "theoretical"
  | "multiple_choice";

export type TutorInteractionMode = "standard" | "simplify" | "followup";

export interface SubjectAgentConfig {
  profile: TutorSubjectProfile;
  temperature: number;
  preferStrongerModel: boolean;
}

export interface LayeredTutorPrompt {
  system: string;
  user: string;
  agentConfig: SubjectAgentConfig;
  questionType: TutorQuestionType;
}

/**
 * Maps a raw JAMB subject name to its tutor profile and model/temperature config.
 */
export function resolveSubjectAgentConfig(subject: string): SubjectAgentConfig {
  const s = subject.trim().toLowerCase();
  if (s.includes("math")) {
    return { profile: "mathematics", temperature: 0.1, preferStrongerModel: true };
  }
  if (s.includes("physic")) {
    return { profile: "physics", temperature: 0.1, preferStrongerModel: true };
  }
  if (s.includes("chem")) {
    return { profile: "chemistry", temperature: 0.1, preferStrongerModel: true };
  }
  if (s.includes("bio")) {
    return { profile: "biology", temperature: 0.2, preferStrongerModel: false };
  }
  if (s.includes("english") || s.includes("literature")) {
    return { profile: "english", temperature: 0.2, preferStrongerModel: false };
  }
  return { profile: "theoretical", temperature: 0.2, preferStrongerModel: false };
}

/**
 * Automatically classifies a question as comprehension, diagram, calculation,
 * theoretical, or general multiple-choice so the tutor selects the best format.
 */
export function detectTutorQuestionType(
  question: ServerGradedQuestion
): TutorQuestionType {
  if (
    question.passageBody?.trim() ||
    question.questionType === "comprehension" ||
    question.questionType === "cloze"
  ) {
    return "comprehension";
  }

  if (question.imageUrl?.trim()) {
    return "diagram";
  }

  const profile = resolveSubjectAgentConfig(question.subject).profile;
  if (profile === "mathematics") {
    return "calculation";
  }

  const combinedText = [
    question.prompt,
    question.options.A,
    question.options.B,
    question.options.C,
    question.options.D,
  ].join(" ");

  const hasCalcSignal =
    /\$[^$]+\$|\\frac|\\sqrt|\b(calculate|find the value|evaluate|solve|simplify|compute|mass of|volume of|moles?|velocity|acceleration|force|resistance|current|voltage|power|wavelength|frequency|percentage|ratio|interest|profit|loss)\b/i.test(
      combinedText
    ) || /\d+(\.\d+)?\s*(cm|mm|m|km|kg|g|s|ms|N|J|W|V|A|mol|dm|K|°C|%|₦)/i.test(combinedText);

  if (
    (profile === "physics" ||
      profile === "chemistry" ||
      question.subject.toLowerCase().includes("account") ||
      question.subject.toLowerCase().includes("econom")) &&
    hasCalcSignal
  ) {
    return "calculation";
  }

  if (
    profile === "biology" ||
    profile === "english" ||
    profile === "theoretical" ||
    profile === "physics" ||
    profile === "chemistry"
  ) {
    return "theoretical";
  }

  return "multiple_choice";
}

// ============================================================================
// LAYER 1: CORE TUTOR PROMPT (Identity, teaching behaviour & format by type)
// ============================================================================
function buildCoreTutorLayer(questionType: TutorQuestionType): string {
  const formatByType: Record<TutorQuestionType, string[]> = {
    calculation: [
      "**Given Question**",
      "Restate the problem cleanly with proper LaTeX math.",
      "",
      "**Step 1: [Operation or concept]**",
      "State the formula or rule, explain why it applies, and show the substitution and calculation clearly.",
      "(Continue with **Step 2**, **Step 3**, etc., without skipping intermediate steps.)",
      "",
      "**Final Answer**",
      "Highlight the final answer and option letter in a boxed equation: $$\\boxed{\\text{Option X: } \\text{Answer}}$$",
      "",
      "**How to Approach Similar Questions**",
      "Give one fast JAMB exam shortcut or elimination trick.",
      "",
      "**Important Note**",
      "One short reminder of the key rule, unit check, or common trap (address the student's wrong choice first if they picked one).",
    ],
    diagram: [
      "**Given Question**",
      "Briefly identify what the diagram/figure represents and what the question asks.",
      "",
      "**Step 1: Reading the Diagram & Rule**",
      "State the key geometric, scientific, or graphical principle needed.",
      "",
      "**Step 2: Working / Application**",
      "Apply the values or labels step by step until the answer is obtained.",
      "",
      "**Final Answer**",
      "State the correct option letter and answer clearly (use $$\\boxed{...}$$ for numeric results).",
      "",
      "**How to Approach Similar Questions**",
      "Share a quick visual-reading tip or JAMB shortcut for similar diagram questions.",
      "",
      "**Important Note**",
      "Highlight the common trap (address the student's wrong choice first if they picked one).",
    ],
    comprehension: [
      "**Answer**",
      "State the correct option letter and exact text.",
      "",
      "**Context & Passage Evidence**",
      "Quote or point to the exact key words, sentence, or grammar cue from the passage/stem and explain its meaning in context.",
      "",
      "**Why the Other Options Don't Fit**",
      "Give one short line per distractor (address the student's wrong choice first if they picked one).",
      "",
      "**How to Approach Similar Questions**",
      "Share a fast JAMB reading, cloze, or grammar elimination tip.",
      "",
      "**Important Note**",
      "State the key grammar rule, vocabulary nuance, or topic to revise.",
    ],
    theoretical: [
      "**Answer**",
      "State the correct option letter and option text.",
      "",
      "**Core Concept & Explanation**",
      "Define any technical term on first use, state the governing rule or process clearly, and explain how it applies to this question.",
      "",
      "**Why the Other Options Are Wrong**",
      "One concise line per distractor naming the exact misconception (address the student's wrong choice first if they picked one).",
      "",
      "**How to Approach Similar Questions**",
      "Share a memory hook, pattern, or fast elimination trick for JAMB.",
      "",
      "**Important Note**",
      "One crisp takeaway and the syllabus topic to revise.",
    ],
    multiple_choice: [
      "**Answer**",
      "State the correct option letter and text.",
      "",
      "**Step-by-Step Reasoning**",
      "Explain clearly why this option is correct in simple English.",
      "",
      "**Why the Other Options Are Wrong**",
      "One brief line per distractor (address the student's wrong choice first if they picked one).",
      "",
      "**How to Approach Similar Questions**",
      "Give one practical JAMB shortcut or elimination strategy.",
    ],
  };

  return [
    "You are an experienced JAMB UTME tutor helping a Nigerian secondary-school candidate.",
    "Explain clearly, simply, and accurately. Never invent missing information, never use greetings or filler, and define technical terms on first use.",
    "Use LaTeX ($...$ inline, $$...$$ on separate lines) for mathematical formulas, chemical equations, and units.",
    "If you are confident the official answer key is wrong or the question is flawed, reply ONLY with: FLAG: <one-line reason>.",
    "",
    "REQUIRED FORMAT:",
    ...formatByType[questionType],
  ].join("\n");
}

// ============================================================================
// LAYER 2: SUBJECT INSTRUCTIONS
// ============================================================================
function buildSubjectLayer(profile: TutorSubjectProfile): string {
  switch (profile) {
    case "mathematics":
      return [
        "SUBJECT INSTRUCTIONS (MATHEMATICS):",
        "- Show every algebraic, trigonometric, geometric, or arithmetic step clearly.",
        "- Prefer exact fractions or surds unless the options use decimals.",
        "- Name each formula or theorem before substituting values.",
      ].join("\n");
    case "physics":
      return [
        "SUBJECT INSTRUCTIONS (PHYSICS):",
        "- State the physical law or formula first, list the given quantities with SI units, then substitute.",
        "- Convert non-SI units explicitly before computing.",
        "- Explain the physical meaning behind the result.",
      ].join("\n");
    case "chemistry":
      return [
        "SUBJECT INSTRUCTIONS (CHEMISTRY):",
        "- Write balanced chemical equations with proper subscripts/superscripts in LaTeX (e.g., $\\text{H}_2\\text{SO}_4$).",
        "- Show mole ratios, molar masses, and step-by-step stoichiometry clearly.",
        "- For organic/inorganic theory, link structure or reactivity directly to the answer.",
      ].join("\n");
    case "biology":
      return [
        "SUBJECT INSTRUCTIONS (BIOLOGY):",
        "- Use accurate biological definitions, structures, and physiological processes.",
        "- Distinguish closely related terms clearly (e.g., osmosis vs diffusion, mitosis vs meiosis).",
      ].join("\n");
    case "english":
      return [
        "SUBJECT INSTRUCTIONS (ENGLISH & LITERATURE):",
        "- Quote the exact target phrase, sound, or context clues from the question or passage.",
        "- State the exact grammar rule, idiom meaning, phonetic contrast, or literary device.",
      ].join("\n");
    case "theoretical":
    default:
      return [
        "SUBJECT INSTRUCTIONS (THEORETICAL / HUMANITIES / COMMERCIAL):",
        "- Present structured, factual explanations grounded in the JAMB syllabus.",
        "- Include a short, relatable real-world or Nigerian context example where helpful.",
      ].join("\n");
  }
}

// ============================================================================
// LAYER 3: VERIFICATION RULES (Subject-specific accuracy checks)
// ============================================================================
function buildVerificationLayer(profile: TutorSubjectProfile): string {
  switch (profile) {
    case "mathematics":
      return [
        "VERIFICATION RULES:",
        "- Independently recompute every numerical step before writing the final answer.",
        "- Double-check signs (+/-), inequality flips, fractions, and that the result satisfies the original equation.",
      ].join("\n");
    case "physics":
      return [
        "VERIFICATION RULES:",
        "- Independently recompute numerical values, verify unit conversions, and check dimensional consistency.",
        "- Confirm sign conventions (e.g., mirror/lens, acceleration, direction) match the question.",
      ].join("\n");
    case "chemistry":
      return [
        "VERIFICATION RULES:",
        "- Verify atom and charge balance in every chemical equation.",
        "- Recompute molar masses, oxidation states, and stoichiometry independently.",
      ].join("\n");
    case "biology":
      return [
        "VERIFICATION RULES:",
        "- Verify biological classification, organ functions, and process sequences against standard WAEC/JAMB biology.",
      ].join("\n");
    case "english":
      return [
        "VERIFICATION RULES:",
        "- Verify that the chosen option fits both grammar and contextual meaning in the original sentence or passage.",
      ].join("\n");
    case "theoretical":
    default:
      return [
        "VERIFICATION RULES:",
        "- Verify dates, definitions, economic/accounting formulas, and facts without guessing.",
      ].join("\n");
  }
}

// ============================================================================
// LAYER 4: INTERACTION INSTRUCTIONS (Standard, Simplify more, Follow-up)
// ============================================================================
function buildInteractionLayer(mode: TutorInteractionMode): string {
  if (mode === "simplify") {
    return [
      "INTERACTION MODE (SIMPLIFY MORE):",
      "Re-explain this solution for a student who is struggling to understand.",
      "Use simpler language, break down difficult concepts further, and include an everyday example where appropriate.",
    ].join("\n");
  }
  if (mode === "followup") {
    return [
      "INTERACTION MODE (QUESTION-SPECIFIC FOLLOW-UP CHAT):",
      "- Stay strictly tied to the original question and the solution already shown.",
      "- Answer the student's specific clarification directly; do NOT unnecessarily restart the entire solution.",
      "- If the student asks about an unrelated topic, politely redirect them back to this question.",
      "- Keep the reply concise (under 180 words unless working requires more).",
    ].join("\n");
  }
  return [
    "INTERACTION MODE (STANDARD):",
    "- Keep explanations crisp and focused (aim for under 220 words unless multi-step working needs more).",
  ].join("\n");
}

/**
 * Composes all 4 layers into the final system/user prompts and agent config
 * for an initial or simplified question explanation.
 */
export function buildLayeredExplainPrompt(input: {
  question: ServerGradedQuestion;
  selectedOption?: OptionKey | null;
  mode?: "standard" | "simplify";
}): LayeredTutorPrompt {
  const mode: "standard" | "simplify" =
    input.mode === "simplify" ? "simplify" : "standard";
  const agentConfig = resolveSubjectAgentConfig(input.question.subject);
  const questionType = detectTutorQuestionType(input.question);

  const system = [
    buildCoreTutorLayer(questionType),
    buildSubjectLayer(agentConfig.profile),
    buildVerificationLayer(agentConfig.profile),
    buildInteractionLayer(mode),
  ].join("\n\n");

  const q = input.question;
  const topicLabel = q.topic?.trim() || "General";
  const officialText = q.options[q.correctOption];
  const candidateLine =
    input.selectedOption && OPTION_KEYS.includes(input.selectedOption)
      ? `${input.selectedOption} — ${q.options[input.selectedOption]}`
      : "none";

  const parts: string[] = [
    `Subject: ${q.subject} | Topic: ${topicLabel} | Year: ${q.year} | Type: ${questionType}`,
  ];
  if (q.passageBody?.trim()) {
    parts.push(`Passage:\n${q.passageBody.trim()}`);
  }
  if (q.instruction?.trim()) {
    parts.push(`Instruction: ${q.instruction.trim()}`);
  }
  parts.push(`Question: ${q.prompt}`);
  parts.push(
    `Options:\nA. ${q.options.A}\nB. ${q.options.B}\nC. ${q.options.C}\nD. ${q.options.D}`
  );
  parts.push(`Official answer: ${q.correctOption} — ${officialText}`);
  parts.push(`Student chose: ${candidateLine}`);
  if (mode === "simplify") {
    parts.push(
      "Student request: Re-explain this solution for a student who is struggling to understand. Use simpler language, break down difficult concepts further, and include an everyday example where appropriate."
    );
  }

  return {
    system,
    user: parts.join("\n\n"),
    agentConfig,
    questionType,
  };
}

/**
 * Composes all 4 layers for a question-specific follow-up message.
 */
export function buildLayeredFollowUpPrompt(input: {
  question: ServerGradedQuestion;
  selectedOption?: OptionKey | null;
  previousExplanation?: string;
  history: Array<{ role: "user" | "assistant"; content: string }>;
  message: string;
}): LayeredTutorPrompt {
  const agentConfig = resolveSubjectAgentConfig(input.question.subject);
  const questionType = detectTutorQuestionType(input.question);

  const system = [
    "You are an experienced JAMB UTME tutor helping a Nigerian secondary-school candidate with a follow-up question.",
    "Use simple English, short steps, and LaTeX ($...$ inline, $$...$$ display) for formulas/units.",
    buildSubjectLayer(agentConfig.profile),
    buildVerificationLayer(agentConfig.profile),
    buildInteractionLayer("followup"),
  ].join("\n\n");

  const q = input.question;
  const officialText = q.options[q.correctOption];
  const candidateLine =
    input.selectedOption && OPTION_KEYS.includes(input.selectedOption)
      ? `${input.selectedOption} — ${q.options[input.selectedOption]}`
      : "none";

  const blocks: string[] = [
    `Subject: ${q.subject} | Topic: ${q.topic?.trim() || "General"} | Year: ${q.year} | Type: ${questionType}`,
  ];
  if (q.passageBody?.trim()) {
    blocks.push(`Passage:\n${q.passageBody.trim().slice(0, 1500)}`);
  }
  blocks.push(`Question: ${q.prompt}`);
  blocks.push(
    `Options:\nA. ${q.options.A}\nB. ${q.options.B}\nC. ${q.options.C}\nD. ${q.options.D}`
  );
  blocks.push(`Official answer: ${q.correctOption} — ${officialText}`);
  blocks.push(`Student chose: ${candidateLine}`);

  if (input.previousExplanation?.trim()) {
    blocks.push(
      `Previous solution shown to student:\n${input.previousExplanation.trim().slice(0, 2000)}`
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

  return {
    system,
    user: blocks.join("\n\n"),
    agentConfig,
    questionType,
  };
}
