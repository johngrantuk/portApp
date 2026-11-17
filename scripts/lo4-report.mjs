// LO4 4.2/4.3/4.4: compare actual numbers with docs/lo4-targets.json and estimate residual faults.
// Usage: node scripts/lo4-report.mjs <coverage-summary.json> <mutation.json> [qr2-samples.json] [flake-runs.txt]
import { readFileSync, existsSync } from "node:fs";

const [, , covPath, mutPath, qr2Path, flakePath] = process.argv;
const T = JSON.parse(readFileSync("docs/lo4-targets.json", "utf8"));
const S = JSON.parse(readFileSync("docs/lo4-survivors.json", "utf8"));
const cov = JSON.parse(readFileSync(covPath, "utf8")).total;
const mut = JSON.parse(readFileSync(mutPath, "utf8"));
const wilson = (k, N, z = 1.96) => {
  const p = k / N, d = 1 + z * z / N, c = p + z * z / (2 * N), w = z * Math.sqrt((p * (1 - p) + z * z / (4 * N)) / N);
  return [(100 * (c - w)) / d, (100 * (c + w)) / d];
};
const out = [];
let flake = null;
const row = (id, what, target, actual, ok) => out.push(`${id.padEnd(4)} ${what.padEnd(34)} target ${String(target).padStart(9)}  actual ${String(actual).padStart(9)}  ${ok === null ? "NOT MEASURED" : ok ? "MET" : "MISSED"}`);

// 4.3 coverage
for (const k of ["statements", "branches", "functions", "lines"])
  row("4.3", `coverage ${k}`, `>= ${T.coverage[k]}%`, `${cov[k].pct}%`, cov[k].pct >= T.coverage[k]);

// mutation per file
const per = {};
const survivors = [];
for (const [file, d] of Object.entries(mut.files)) {
  const name = file.split("/").pop();
  const r = (per[name] ??= { killed: 0, surv: 0, none: 0 });
  for (const m of d.mutants) {
    if (m.status === "Killed" || m.status === "Timeout") r.killed++;
    else if (m.status === "Survived") { r.surv++; survivors.push(`${name}:${m.location.start.line}`); }
    else if (m.status === "NoCoverage") r.none++;
  }
}
const score = (r) => (100 * r.killed) / (r.killed + r.surv + r.none);
const tot = Object.values(per).reduce((a, r) => ({ killed: a.killed + r.killed, surv: a.surv + r.surv, none: a.none + r.none }), { killed: 0, surv: 0, none: 0 });
const n = tot.killed + tot.surv + tot.none;
row("4.3", "mutation score overall", `>= ${T.mutation.overall}%`, `${score(tot).toFixed(2)}%`, score(tot) >= T.mutation.overall);
for (const f of T.mutation.pureLogicFiles.files)
  row("4.3", `mutation ${f}`, `>= ${T.mutation.pureLogicFiles.min}%`, `${score(per[f]).toFixed(2)}%`, score(per[f]) >= T.mutation.pureLogicFiles.min);
row("4.3", "mutation portfolio.ts", `>= ${T.mutation.portfolioTs}%`, `${score(per["portfolio.ts"]).toFixed(2)}%`, score(per["portfolio.ts"]) >= T.mutation.portfolioTs);

// requirements
const ids = [...readFileSync("docs/requirements.md", "utf8").matchAll(/^\| ((?:FR|QR|LR|RR)-\d+) \|/gm)].map((m) => m[1]);
const { readdirSync } = await import("node:fs");
const tests = readdirSync("tests").filter((f) => f.endsWith(".test.ts")).map((f) => readFileSync(`tests/${f}`, "utf8"));
const covered = ids.filter((id) => tests.some((t) => new RegExp(`\\b${id}\\b`).test(t))).length;
row("4.3", "requirements with automated test", `${T.requirements.coveredRatio}%`, `${covered}/${ids.length}`, (100 * covered) / ids.length >= T.requirements.coveredRatio);

// performance
if (qr2Path && existsSync(qr2Path)) {
  const q = JSON.parse(readFileSync(qr2Path, "utf8"));
  const ms = [...q.samplesMs].sort((a, b) => a - b);
  const mean = ms.reduce((a, b) => a + b, 0) / ms.length;
  const sd = Math.sqrt(ms.reduce((a, b) => a + (b - mean) ** 2, 0) / (ms.length - 1));
  const p = (x) => ms[Math.min(ms.length - 1, Math.ceil(x * ms.length) - 1)];
  out.push(`     QR-2 samples n=${ms.length}: mean ${mean.toFixed(3)} ms, sd ${sd.toFixed(3)}, median ${p(0.5).toFixed(3)}, p95 ${p(0.95).toFixed(3)}, p99 ${p(0.99).toFixed(3)}, max ${ms.at(-1).toFixed(3)}`);
  row("4.3", "QR-2 p99 (ms)", `<= ${T.performance.qr2.targetP99Ms}`, p(0.99).toFixed(2), p(0.99) <= T.performance.qr2.targetP99Ms);
}
row("4.3", "QR-1 live refresh (s)", `<= ${T.performance.qr1.targetS}`, "-", null);
if (flakePath && existsSync(flakePath)) {
  const lines = readFileSync(flakePath, "utf8").trim().split("\n");
  const fails = lines.filter((l) => /FAIL/.test(l)).length;
  row("4.3", `flaky: failures in ${lines.length} runs`, `<= ${T.stability.maxFailures}`, fails, fails <= T.stability.maxFailures);
  flake = { fails, runs: lines.length };
}

// 4.4 statistics
const [lo, hi] = wilson(tot.killed, n);
const cat = { equivalent: 0, "mock-limited": 0, "real-gap": 0 };
const unclassified = [];
for (const s of survivors) (S[s] ? (cat[S[s][0]]++) : unclassified.push(s));
const adj = (100 * tot.killed) / (n - cat.equivalent);
const need90 = Math.ceil(0.9 * (n - cat.equivalent)) - tot.killed;
const needPortfolio = (() => { const r = per["portfolio.ts"]; return Math.ceil(0.9 * (r.killed + r.surv + r.none)) - r.killed; })();
if (flake) { const [fl, fh] = wilson(flake.fails, flake.runs); out.push(`     flake rate ${flake.fails}/${flake.runs} = ${(100 * flake.fails / flake.runs).toFixed(2)}%, Wilson 95% CI [${fl.toFixed(2)}%, ${fh.toFixed(2)}%]`); }
out.push("", "4.4 statistics (mutants as a sample of possible small faults)");
out.push(`     valid mutants ${n}: killed ${tot.killed}, survived ${tot.surv}, no coverage ${tot.none}`);
out.push(`     mutation score ${score(tot).toFixed(2)}%, Wilson 95% CI [${lo.toFixed(2)}%, ${hi.toFixed(2)}%]`);
out.push(`     survivors classified: equivalent ${cat.equivalent}, mock-limited ${cat["mock-limited"]}, real gap ${cat["real-gap"]}, unclassified ${unclassified.length}${unclassified.length ? " (" + unclassified.join(", ") + ")" : ""}`);
out.push(`     score excluding equivalent mutants: ${adj.toFixed(2)}%`);
out.push(`     undetected-fault fraction ~ ${(100 * (cat["real-gap"] + cat["mock-limited"]) / n).toFixed(1)}% of mutants (real gap + mock-limited), i.e. about ${cat["real-gap"] + cat["mock-limited"]} of ${n} small faults would pass the suite`);
out.push(`     to reach portfolio.ts 90%: kill ${Math.max(0, needPortfolio)} more mutants there (real gaps in portfolio.ts: ${survivors.filter((s) => s.startsWith("portfolio.ts") && S[s]?.[0] === "real-gap").length})`);
out.push(`     to reach a 95% overall score: kill ${Math.max(0, Math.ceil(0.95 * (n - cat.equivalent)) - tot.killed)} more (real gaps ${cat["real-gap"]}; mock-limited ${cat["mock-limited"]} need a stricter double)`);
console.log(out.join("\n"));
