import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import katex from "katex";

interface RawPassage {
  _id?: string;
  id?: string;
  label?: string;
  title?: string;
  type?: string;
  text: string;
}

interface RawQuestion {
  _id?: string;
  year?: number;
  number?: number;
  topic?: string;
  instruction?: string | null;
  passageId?: string | null;
  stem?: string;
  targetSpan?: string | null;
  options?: Record<string, string>;
  answer?: string;
  explanation?: string | null;
  imageUrl?: string | null;
  parseStatus?: string;
}

interface RawDataset {
  subject: string;
  year?: number;
  passages?: RawPassage[];
  questions?: RawQuestion[];
}

interface DatasetJob {
  sourceFile: string;
  id: string;
  title: string;
  subject: string;
  year: number;
  outputFileName: string;
  downloadFileName: string;
  category: "Past Questions" | "Practice Pack";
}

const JOBS: DatasetJob[] = [
  {
    sourceFile: "english-2018-clean.json",
    id: "jamb-english-2018",
    title: "JAMB Use of English 2018 Past Questions",
    subject: "English",
    year: 2018,
    outputFileName: "jamb-english-2018.pdf",
    downloadFileName: "Scrimm-JAMB-English-2018.pdf",
    category: "Past Questions",
  },
  {
    sourceFile: "english-2017-clean.json",
    id: "jamb-english-2017",
    title: "JAMB Use of English 2017 Past Questions",
    subject: "English",
    year: 2017,
    outputFileName: "jamb-english-2017.pdf",
    downloadFileName: "Scrimm-JAMB-English-2017.pdf",
    category: "Past Questions",
  },
  {
    sourceFile: "english-2016-clean.json",
    id: "jamb-english-2016",
    title: "JAMB Use of English 2016 Past Questions",
    subject: "English",
    year: 2016,
    outputFileName: "jamb-english-2016.pdf",
    downloadFileName: "Scrimm-JAMB-English-2016.pdf",
    category: "Past Questions",
  },
  {
    sourceFile: "maths-2018-clean.json",
    id: "jamb-mathematics-2018",
    title: "JAMB Mathematics 2018 Past Questions",
    subject: "Mathematics",
    year: 2018,
    outputFileName: "jamb-mathematics-2018.pdf",
    downloadFileName: "Scrimm-JAMB-Mathematics-2018.pdf",
    category: "Past Questions",
  },
  {
    sourceFile: "maths-2014-clean.json",
    id: "jamb-mathematics-2014",
    title: "JAMB Mathematics 2014 Past Questions",
    subject: "Mathematics",
    year: 2014,
    outputFileName: "jamb-mathematics-2014.pdf",
    downloadFileName: "Scrimm-JAMB-Mathematics-2014.pdf",
    category: "Past Questions",
  },
  {
    sourceFile: "physics-2014-clean.json",
    id: "jamb-physics-2014",
    title: "JAMB Physics 2014 Past Questions",
    subject: "Physics",
    year: 2014,
    outputFileName: "jamb-physics-2014.pdf",
    downloadFileName: "Scrimm-JAMB-Physics-2014.pdf",
    category: "Past Questions",
  },
  {
    sourceFile: "chemistry-2015-clean.json",
    id: "jamb-chemistry-2015",
    title: "JAMB Chemistry 2015 Past Questions",
    subject: "Chemistry",
    year: 2015,
    outputFileName: "jamb-chemistry-2015.pdf",
    downloadFileName: "Scrimm-JAMB-Chemistry-2015.pdf",
    category: "Past Questions",
  },
  {
    sourceFile: "biology-2018-clean.json",
    id: "jamb-biology-2018",
    title: "JAMB Biology 2018 Past Questions",
    subject: "Biology",
    year: 2018,
    outputFileName: "jamb-biology-2018.pdf",
    downloadFileName: "Scrimm-JAMB-Biology-2018.pdf",
    category: "Past Questions",
  },
  {
    sourceFile: "geography-2015-clean.json",
    id: "jamb-geography-2015",
    title: "JAMB Geography 2015 Past Questions",
    subject: "Geography",
    year: 2015,
    outputFileName: "jamb-geography-2015.pdf",
    downloadFileName: "Scrimm-JAMB-Geography-2015.pdf",
    category: "Past Questions",
  },
  {
    sourceFile: "literature-2018-clean.json",
    id: "jamb-literature-2018",
    title: "JAMB Literature-in-English 2018 Past Questions",
    subject: "Literature-in-English",
    year: 2018,
    outputFileName: "jamb-literature-2018.pdf",
    downloadFileName: "Scrimm-JAMB-Literature-2018.pdf",
    category: "Past Questions",
  },
  {
    sourceFile: "literature-syllabus-batch1.json",
    id: "jamb-literature-principles-2026",
    title: "Literature-in-English: General Literary Principles Pack",
    subject: "Literature-in-English",
    year: 2026,
    outputFileName: "jamb-literature-principles-2026.pdf",
    downloadFileName: "Scrimm-Literature-General-Principles-2026.pdf",
    category: "Practice Pack",
  },
  {
    sourceFile: "literature-so-the-path-does-not-die.json",
    id: "jamb-literature-so-the-path-does-not-die-2026",
    title: "So the Path Does Not Die — 60 Practice Questions",
    subject: "Literature-in-English",
    year: 2026,
    outputFileName: "jamb-literature-so-the-path-does-not-die-2026.pdf",
    downloadFileName: "Scrimm-So-the-Path-Does-Not-Die-Questions.pdf",
    category: "Practice Pack",
  },
  {
    sourceFile: "lekki-headmaster-2027.json",
    id: "jamb-lekki-headmaster-2027",
    title: "The Lekki Headmaster (2027 Novel) — 240 Questions",
    subject: "The Lekki Headmaster",
    year: 2027,
    outputFileName: "jamb-lekki-headmaster-2027.pdf",
    downloadFileName: "Scrimm-The-Lekki-Headmaster-2027-Questions.pdf",
    category: "Practice Pack",
  },
];

const ROOT = process.cwd();
const IMPORTS_DIR = path.join(ROOT, "data", "imports");
const PUBLIC_DIR = path.join(ROOT, "public");
const MATERIALS_DIR = path.join(PUBLIC_DIR, "materials");

function findChromeBinary(): string {
  const candidates = [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  throw new Error("Could not find Chrome or Edge binary for PDF printing.");
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function renderMathAndText(input: string): string {
  if (!input) return "";
  // Support $$...$$, \[...\], $...$, and \(...\)
  const tokenRegex =
    /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\$([^$\n]+?)\$|\\\(([\s\S]+?)\\\)/g;

  let result = "";
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(input)) !== null) {
    if (match.index > lastIndex) {
      result += escapeHtml(input.slice(lastIndex, match.index));
    }
    const isDisplay = Boolean(match[1] ?? match[2]);
    const tex = (match[1] ?? match[2] ?? match[3] ?? match[4] ?? "").trim();
    try {
      result += katex.renderToString(tex, {
        displayMode: isDisplay,
        throwOnError: false,
        strict: false,
      });
    } catch {
      result += escapeHtml(match[0]);
    }
    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < input.length) {
    result += escapeHtml(input.slice(lastIndex));
  }

  return result.replaceAll("\n", "<br />");
}

function highlightTargetSpan(stemHtml: string, targetSpan?: string | null): string {
  if (!targetSpan || !targetSpan.trim()) return stemHtml;
  const escapedTarget = escapeHtml(targetSpan.trim());
  if (!stemHtml.includes(escapedTarget)) return stemHtml;
  return stemHtml.replace(
    escapedTarget,
    `<span class="target-span">${escapedTarget}</span>`,
  );
}

function loadImageAsDataUri(imageUrl?: string | null): string | null {
  if (!imageUrl) return null;
  const rel = imageUrl.replace(/^\/+/, "");
  const fullPath = path.join(PUBLIC_DIR, rel);
  if (!fs.existsSync(fullPath)) return null;
  const ext = path.extname(fullPath).toLowerCase();
  const mime =
    ext === ".png"
      ? "image/png"
      : ext === ".jpg" || ext === ".jpeg"
        ? "image/jpeg"
        : ext === ".webp"
          ? "image/webp"
          : ext === ".svg"
            ? "image/svg+xml"
            : "application/octet-stream";
  const b64 = fs.readFileSync(fullPath).toString("base64");
  return `data:${mime};base64,${b64}`;
}

function loadKatexCssWithLocalFonts(): string {
  const cssPath = path.join(ROOT, "node_modules", "katex", "dist", "katex.min.css");
  const fontsDirUrl = pathToFileURL(
    path.join(ROOT, "node_modules", "katex", "dist", "fonts"),
  ).href;
  const rawCss = fs.readFileSync(cssPath, "utf8");
  return rawCss.replaceAll("url(fonts/", `url(${fontsDirUrl}/`);
}

function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function getPdfPageCount(pdfPath: string): number {
  try {
    const out = execFileSync(
      "python",
      ["-c", `import pymupdf, sys; doc = pymupdf.open(sys.argv[1]); print(len(doc))`, pdfPath],
      { encoding: "utf8" },
    ).trim();
    const n = Number.parseInt(out, 10);
    return Number.isFinite(n) && n > 0 ? n : 1;
  } catch {
    return 1;
  }
}

function buildHtml(job: DatasetJob, dataset: RawDataset, katexCss: string): string {
  const passagesById = new Map<string, RawPassage>();
  for (const p of dataset.passages ?? []) {
    const pid = p._id ?? p.id;
    if (pid) passagesById.set(pid, p);
  }

  const validQuestions = (dataset.questions ?? []).filter(
    (q) =>
      q.parseStatus !== "failed" &&
      typeof q.stem === "string" &&
      q.stem.trim().length > 0 &&
      q.options &&
      Object.keys(q.options).length >= 2,
  );

  const printedPassages = new Set<string>();
  let lastInstruction = "";
  let lastImageUrl = "";

  const questionBlocks: string[] = [];

  validQuestions.forEach((q, idx) => {
    const displayNum = idx + 1;

    // Passage card if newly referenced
    if (q.passageId && !printedPassages.has(q.passageId)) {
      const passage = passagesById.get(q.passageId);
      if (passage) {
        printedPassages.add(q.passageId);
        const label = passage.label || passage.title || `PASSAGE`;
        const typeBadge = passage.type
          ? `<span class="passage-type">${escapeHtml(passage.type.toUpperCase())}</span>`
          : "";
        questionBlocks.push(`
          <div class="passage-box">
            <div class="passage-header">
              <span class="passage-label">${escapeHtml(label)}</span>
              ${typeBadge}
            </div>
            <div class="passage-text">${renderMathAndText(passage.text)}</div>
          </div>
        `);
      }
    }

    // Instruction banner when it changes
    const instr = (q.instruction ?? "").trim();
    if (instr && instr !== lastInstruction) {
      lastInstruction = instr;
      questionBlocks.push(`
        <div class="instruction-bar">${renderMathAndText(instr)}</div>
      `);
    }

    // Image / Diagram handling (avoid repeating same diagram for grouped questions)
    let figureHtml = "";
    if (q.imageUrl) {
      if (q.imageUrl !== lastImageUrl) {
        const dataUri = loadImageAsDataUri(q.imageUrl);
        if (dataUri) {
          figureHtml = `
            <div class="figure-wrap">
              <img src="${dataUri}" alt="Diagram for Question ${displayNum}" />
            </div>
          `;
        }
        lastImageUrl = q.imageUrl;
      } else {
        figureHtml = `<div class="figure-ref">Refer to the diagram above.</div>`;
      }
    } else {
      lastImageUrl = "";
    }

    const stemHtml = highlightTargetSpan(
      renderMathAndText(q.stem ?? ""),
      q.targetSpan,
    );

    const optEntries = Object.entries(q.options ?? {});
    const isCompactOptions = optEntries.every(
      ([, val]) => String(val).length <= 34,
    );

    const optionsHtml = optEntries
      .map(
        ([key, val]) => `
          <div class="option-item">
            <span class="option-key">${escapeHtml(key)}.</span>
            <span class="option-val">${renderMathAndText(String(val))}</span>
          </div>
        `,
      )
      .join("");

    questionBlocks.push(`
      <div class="q-card">
        ${figureHtml}
        <div class="q-row">
          <span class="q-num">${displayNum}.</span>
          <div class="q-body">
            <div class="q-stem">${stemHtml}</div>
            <div class="options-grid ${isCompactOptions ? "two-col" : "one-col"}">
              ${optionsHtml}
            </div>
          </div>
        </div>
      </div>
    `);
  });

  // Quick Answer Key Grid
  const quickKeyHtml = validQuestions
    .map(
      (q, idx) =>
        `<div class="key-cell"><span class="key-n">${idx + 1}.</span> <strong>${escapeHtml(q.answer ?? "-")}</strong></div>`,
    )
    .join("");

  // Explanations list (only for questions that have an explanation)
  const explainedQuestions = validQuestions
    .map((q, idx) => ({ num: idx + 1, answer: q.answer ?? "-", explanation: (q.explanation ?? "").trim() }))
    .filter((item) => item.explanation.length > 0);

  const explanationsHtml =
    explainedQuestions.length > 0
      ? `
        <h3 class="sub-heading">Explanations</h3>
        <div class="exp-list">
          ${explainedQuestions
            .map(
              (item) => `
                <div class="exp-item">
                  <span class="exp-badge">${item.num}. ${escapeHtml(item.answer)}</span>
                  <span class="exp-text">${renderMathAndText(item.explanation)}</span>
                </div>
              `,
            )
            .join("")}
        </div>
      `
      : "";

  const passageCount = printedPassages.size;
  const imageCount = validQuestions.filter((q) => Boolean(q.imageUrl)).length;
  const metaParts = [
    `${validQuestions.length} Questions`,
    passageCount > 0 ? `${passageCount} ${passageCount === 1 ? "Passage" : "Passages"}` : null,
    imageCount > 0 ? `${imageCount} ${imageCount === 1 ? "Diagram" : "Diagrams"}` : null,
    "Answer Key Included",
  ].filter(Boolean);

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(job.title)}</title>
  <style>
    ${katexCss}

    @page {
      size: A4;
      margin: 15mm 14mm 16mm 14mm;
    }

    * {
      box-sizing: border-box;
    }

    body {
      margin: 0;
      font-family: "Segoe UI", -apple-system, BlinkMacSystemFont, Roboto, Helvetica, Arial, sans-serif;
      font-size: 10.2pt;
      line-height: 1.48;
      color: #111827;
      background: #ffffff;
    }

    .cover-header {
      border-bottom: 2px solid #2563eb;
      padding-bottom: 12px;
      margin-bottom: 16px;
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 16px;
    }

    .brand-pill {
      display: inline-block;
      font-size: 7.8pt;
      font-weight: 800;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: #2563eb;
      background: #eff6ff;
      border: 1px solid #bfdbfe;
      padding: 2px 8px;
      border-radius: 999px;
      margin-bottom: 6px;
    }

    h1.doc-title {
      margin: 0;
      font-size: 17pt;
      font-weight: 800;
      color: #0f172a;
      line-height: 1.2;
    }

    .doc-meta {
      margin-top: 5px;
      font-size: 8.8pt;
      color: #475569;
      font-weight: 500;
    }

    .doc-year {
      font-size: 20pt;
      font-weight: 800;
      color: #2563eb;
      line-height: 1;
      text-align: right;
    }

    .doc-cat {
      font-size: 7.8pt;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: #64748b;
      margin-top: 3px;
      text-align: right;
    }

    .passage-box {
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-left: 3.5px solid #2563eb;
      border-radius: 8px;
      padding: 10px 13px;
      margin: 12px 0 14px 0;
      page-break-inside: avoid;
    }

    .passage-header {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-bottom: 6px;
    }

    .passage-label {
      font-size: 8.5pt;
      font-weight: 800;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: #1e40af;
    }

    .passage-type {
      font-size: 7.2pt;
      font-weight: 700;
      color: #475569;
      background: #e2e8f0;
      padding: 1px 6px;
      border-radius: 4px;
    }

    .passage-text {
      font-size: 9.6pt;
      line-height: 1.56;
      color: #1e293b;
      text-align: justify;
    }

    .instruction-bar {
      background: #eff6ff;
      color: #1e3a8a;
      border-radius: 6px;
      padding: 5px 10px;
      margin: 12px 0 8px 0;
      font-size: 8.8pt;
      font-style: italic;
      font-weight: 600;
      page-break-after: avoid;
    }

    .q-card {
      padding: 7px 0 9px 0;
      border-bottom: 1px solid #f1f5f9;
      page-break-inside: avoid;
    }

    .figure-wrap {
      margin: 4px 0 8px 22px;
      text-align: left;
    }

    .figure-wrap img {
      max-width: 100%;
      max-height: 205px;
      object-fit: contain;
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      padding: 4px;
      background: #ffffff;
    }

    .figure-ref {
      margin: 0 0 4px 22px;
      font-size: 8.4pt;
      font-style: italic;
      color: #64748b;
    }

    .q-row {
      display: flex;
      align-items: flex-start;
      gap: 6px;
    }

    .q-num {
      font-weight: 800;
      color: #1e40af;
      min-width: 24px;
      font-size: 9.8pt;
    }

    .q-body {
      flex: 1;
      min-width: 0;
    }

    .q-stem {
      font-weight: 500;
      color: #0f172a;
      margin-bottom: 5px;
    }

    .target-span {
      text-decoration: underline;
      font-weight: 700;
    }

    .options-grid {
      display: grid;
      gap: 3px 16px;
      font-size: 9.6pt;
    }

    .options-grid.two-col {
      grid-template-columns: 1fr 1fr;
    }

    .options-grid.one-col {
      grid-template-columns: 1fr;
    }

    .option-item {
      display: flex;
      align-items: baseline;
      gap: 5px;
      color: #334155;
    }

    .option-key {
      font-weight: 700;
      color: #0f172a;
      min-width: 16px;
    }

    .answer-section {
      page-break-before: always;
      padding-top: 4px;
    }

    .section-heading {
      margin: 0 0 10px 0;
      font-size: 13.5pt;
      font-weight: 800;
      color: #0f172a;
      border-bottom: 2px solid #2563eb;
      padding-bottom: 6px;
    }

    .sub-heading {
      margin: 16px 0 8px 0;
      font-size: 11pt;
      font-weight: 800;
      color: #1e3a8a;
    }

    .key-grid {
      display: grid;
      grid-template-columns: repeat(5, 1fr);
      gap: 5px 10px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      padding: 10px 12px;
      font-size: 9.2pt;
    }

    .key-cell {
      color: #334155;
    }

    .key-n {
      color: #64748b;
      display: inline-block;
      min-width: 24px;
    }

    .exp-list {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .exp-item {
      font-size: 9.2pt;
      line-height: 1.45;
      color: #334155;
      padding: 4px 0;
      border-bottom: 1px solid #f1f5f9;
      page-break-inside: avoid;
    }

    .exp-badge {
      display: inline-block;
      font-weight: 800;
      color: #1e40af;
      background: #eff6ff;
      border-radius: 4px;
      padding: 0px 6px;
      margin-right: 6px;
      font-size: 8.6pt;
    }

    .footer-note {
      margin-top: 18px;
      padding-top: 8px;
      border-top: 1px solid #e2e8f0;
      font-size: 8pt;
      color: #94a3b8;
      text-align: center;
    }
  </style>
</head>
<body>
  <header class="cover-header">
    <div>
      <div class="brand-pill">Scrimm Educational</div>
      <h1 class="doc-title">${escapeHtml(job.title)}</h1>
      <div class="doc-meta">${escapeHtml(metaParts.join(" · "))}</div>
    </div>
    <div>
      <div class="doc-year">${job.year}</div>
      <div class="doc-cat">${escapeHtml(job.category)}</div>
    </div>
  </header>

  <main>
    ${questionBlocks.join("\n")}
  </main>

  <section class="answer-section">
    <h2 class="section-heading">Answer Key &amp; Explanations — ${escapeHtml(job.title)}</h2>
    <div class="key-grid">
      ${quickKeyHtml}
    </div>
    ${explanationsHtml}
    <div class="footer-note">
      Prepared by Scrimm Educational · scrimm.vercel.app
    </div>
  </section>
</body>
</html>`;
}

function main() {
  const chromeBin = findChromeBinary();
  fs.mkdirSync(MATERIALS_DIR, { recursive: true });
  const katexCss = loadKatexCssWithLocalFonts();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "scrimm-pdfs-"));

  const generatedMeta: Array<{
    id: string;
    title: string;
    subject: string;
    year: number;
    category: string;
    pages: number;
    fileSize: string;
    fileName: string;
    href: string;
  }> = [];

  try {
    for (const job of JOBS) {
      const srcPath = path.join(IMPORTS_DIR, job.sourceFile);
      if (!fs.existsSync(srcPath)) {
        console.warn(`Skipping missing dataset: ${job.sourceFile}`);
        continue;
      }

      const dataset = JSON.parse(fs.readFileSync(srcPath, "utf8")) as RawDataset;
      const html = buildHtml(job, dataset, katexCss);
      const htmlPath = path.join(tmpDir, `${job.id}.html`);
      const pdfPath = path.join(MATERIALS_DIR, job.outputFileName);
      fs.writeFileSync(htmlPath, html, "utf8");

      execFileSync(
        chromeBin,
        [
          "--headless=new",
          "--disable-gpu",
          "--no-sandbox",
          "--no-pdf-header-footer",
          `--print-to-pdf=${pdfPath}`,
          pathToFileURL(htmlPath).href,
        ],
        { stdio: "pipe" },
      );

      const stats = fs.statSync(pdfPath);
      const pages = getPdfPageCount(pdfPath);
      const fileSize = formatFileSize(stats.size);

      generatedMeta.push({
        id: job.id,
        title: job.title,
        subject: job.subject,
        year: job.year,
        category: job.category,
        pages,
        fileSize,
        fileName: job.downloadFileName,
        href: `/materials/${job.outputFileName}`,
      });

      console.log(
        `OK  ${job.outputFileName.padEnd(48)} ${String(pages).padStart(2)} pages  ${fileSize}`,
      );
    }

    console.log("\n--- MANIFEST JSON ---");
    console.log(JSON.stringify(generatedMeta, null, 2));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main();
