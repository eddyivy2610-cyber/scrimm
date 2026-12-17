import fs from "node:fs";
import path from "node:path";
import mongoose from "mongoose";
import { importDataDirectory } from "../src/lib/data-importer";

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

async function main() {
  loadEnvLocal();
  const dryRun = process.argv.includes("--dry-run");
  const summary = await importDataDirectory({ dryRun });

  console.log("=== JAMB UTME Import Summary ===");
  console.log(`Mode: ${summary.dryRun ? "DRY RUN" : "WRITE TO MONGODB"}`);
  console.log(`Files: ${summary.totalFiles}, Scanned: ${summary.totalScanned}, Valid: ${summary.validCount}`);
  console.log(
    `Inserted: ${summary.inserted}, Updated: ${summary.updated}, Unchanged: ${summary.unchanged}, Skipped: ${summary.skipped}`
  );
  console.log(`Passages upserted: ${summary.passagesUpserted}`);

  if (summary.issues.length > 0) {
    console.log(`\nSkipped / Issues (${summary.issues.length}):`);
    for (const issue of summary.issues) {
      console.log(`  [${issue.severity.toUpperCase()}] ${issue.file}#${issue.index} (${issue.code}): ${issue.message}`);
    }
  }

  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error("Import failed:", err);
  process.exit(1);
});
