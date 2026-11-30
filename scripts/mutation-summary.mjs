// LO3 3.3: per-file mutation score table from a Stryker JSON report.
// Usage: node scripts/mutation-summary.mjs <report.json> [--from-line file:line]
// Score = (killed + timeout) / (killed + timeout + survived + no coverage); ignored and error mutants are excluded.
import { readFileSync } from "node:fs";

const [, , path, flag, skip] = process.argv;
const report = JSON.parse(readFileSync(path, "utf8"));
const [skipFile, skipLine] = flag === "--from-line" ? skip.split(":") : [null, 0];

const rows = [];
const total = { killed: 0, survived: 0, none: 0 };
for (const [file, data] of Object.entries(report.files)) {
  const r = { file, killed: 0, survived: 0, none: 0 };
  for (const m of data.mutants) {
    if (file.endsWith(skipFile ?? "\0") && m.location.start.line < Number(skipLine)) continue;
    if (m.status === "Killed" || m.status === "Timeout") r.killed++;
    else if (m.status === "Survived") r.survived++;
    else if (m.status === "NoCoverage") r.none++;
  }
  rows.push(r);
  for (const k of Object.keys(total)) total[k] += r[k];
}
const pct = (r) => ((100 * r.killed) / Math.max(1, r.killed + r.survived + r.none)).toFixed(2);
for (const r of rows) console.log(`${r.file.padEnd(34)} score ${pct(r).padStart(6)}  killed ${String(r.killed).padStart(3)}  survived ${String(r.survived).padStart(3)}  no-coverage ${r.none}`);
console.log(`${"TOTAL".padEnd(34)} score ${pct(total).padStart(6)}  killed ${String(total.killed).padStart(3)}  survived ${String(total.survived).padStart(3)}  no-coverage ${total.none}`);
