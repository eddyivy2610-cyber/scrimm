import fs from "node:fs";
import path from "node:path";
import { inspectDataDirectory } from "../src/lib/data-importer";

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (match && !process.env[match[1]]) {
      process.env[match[1]] = match[2].replace(/^['"]|['"]$/g, "");
    }
  }
}

loadEnvLocal();

const report = inspectDataDirectory();

console.log("=== JAMB UTME /data Inspection Report ===");
console.log(`Directory: ${report.dataDir}`);
console.log(`Files found: ${report.totalFiles}`);
console.log(`Total records scanned: ${report.totalScanned}`);
console.log(`Valid questions: ${report.validCount}`);
console.log(`Errors: ${report.errorCount}, Warnings: ${report.warningCount}`);
console.log(`Passages detected: ${report.passages.length}`);
console.log(`Detected fields: ${report.detectedFields.join(", ") || "(none)"}`);
console.log("\nBy Subject:");
for (const [subject, stats] of Object.entries(report.bySubject)) {
  const yearBreakdown = Object.entries(stats.years)
    .map(([y, count]) => `${y}:${count}`)
    .join(", ");
  console.log(`  - ${subject}: ${stats.total} (${yearBreakdown})`);
}

console.log("\nFiles:");
for (const f of report.files) {
  console.log(
    `  - ${f.file}: ${f.validRecords}/${f.totalRecords} valid | passages=${f.passageCount}, images=${f.imageCount}, math=${f.mathCount}, errors=${f.errorCount}`
  );
}

if (report.issues.length > 0) {
  console.log("\nIssues:");
  for (const issue of report.issues) {
    console.log(
      `  [${issue.severity.toUpperCase()}] ${issue.file}#${issue.index} (${issue.code}): ${issue.message}`
    );
  }
} else {
  console.log("\nIssues: None detected.");
}
