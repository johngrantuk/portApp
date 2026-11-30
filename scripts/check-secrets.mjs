// RR-5 automated check (LO5 5.1 / 5.3). Exit code 1 if any check fails. Never prints secret values.
// 1. No client component or client hook reads process.env or imports from lib/server.
// 2. Every file under src/lib/server imports "server-only".
// 3. No env file other than .env.example is tracked, and .env.local is git-ignored.
// 4. No tracked file contains an Alchemy-style key URL.
// 5. If .env.local exists (local runs only), no tracked file contains its secret values or addresses.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const root = process.argv[2] ?? process.cwd();
const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" });
const walk = (dir) =>
  readdirSync(join(root, dir), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
  );
const read = (f) => readFileSync(join(root, f), "utf8");

const results = [];
const check = (id, name, problems) => results.push({ id, name, problems });

const src = walk("src").filter((f) => /\.(ts|tsx)$/.test(f));
const isClient = (f) => /^\s*["']use client["']/.test(read(f));
const clientFiles = src.filter(isClient);

check(
  "RR-5.1",
  `client files (${clientFiles.length}) do not read process.env or import lib/server`,
  clientFiles.flatMap((f) => {
    const t = read(f);
    return [
      /process\.env/.test(t) && `${f}: reads process.env`,
      /from\s+["']@\/lib\/server|from\s+["'][./]+\/server\//.test(t) && `${f}: imports lib/server`,
    ].filter(Boolean);
  }),
);

const serverFiles = src.filter((f) => f.startsWith(join("src", "lib", "server")));
check(
  "RR-5.2",
  `server files (${serverFiles.length}) import "server-only"`,
  serverFiles.filter((f) => !/import\s+["']server-only["']/.test(read(f))).map((f) => `${f}: missing server-only`),
);

const tracked = git("ls-files").split("\n").filter(Boolean);
const trackedEnv = tracked.filter((f) => /(^|\/)\.env/.test(f) && !f.endsWith(".env.example"));
let ignored = true;
try {
  git("check-ignore", "-q", ".env.local");
} catch {
  ignored = false;
}
check("RR-5.3", ".env.local is git-ignored and no env file is tracked", [
  ...trackedEnv.map((f) => `${f}: env file is tracked`),
  ...(ignored ? [] : [".env.local is not git-ignored"]),
]);

const textFiles = tracked.filter((f) => existsSync(join(root, f)) && !/\.(png|ico|jpg|svg|lock)$|package-lock/.test(f));
// Keys starting "dummy" are the fake values used in tests and saved test output; real keys never do.
const keyUrl = /\.g\.alchemy\.com\/v2\/(?!dummy)[A-Za-z0-9_-]{16,}/;
check(
  "RR-5.4",
  `no Alchemy key URL in ${textFiles.length} tracked files`,
  textFiles.filter((f) => keyUrl.test(read(f))).map((f) => `${f}: contains an Alchemy key URL`),
);

const envLocal = join(root, ".env.local");
if (existsSync(envLocal)) {
  const values = readFileSync(envLocal, "utf8")
    .split("\n")
    .filter((l) => l.trim() && !l.trim().startsWith("#"))
    .flatMap((l) => {
      const v = l.slice(l.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "");
      return l.startsWith("PORTFOLIO_ADDRESSES") ? v.split(",").map((x) => x.split(":")[0].trim()) : [v];
    })
    .filter((v) => v.length >= 8);
  const hits = textFiles.flatMap((f) => {
    const t = read(f).toLowerCase();
    return values.filter((v) => t.includes(v.toLowerCase())).map(() => `${f}: contains a value from .env.local`);
  });
  check("RR-5.5", `no tracked file contains any of ${values.length} values from .env.local`, hits);
} else {
  results.push({ id: "RR-5.5", name: ".env.local absent (CI): value scan skipped", problems: [], skipped: true });
}

let failed = 0;
for (const r of results) {
  const status = r.skipped ? "SKIP" : r.problems.length ? "FAIL" : "PASS";
  if (status === "FAIL") failed++;
  console.log(`${status}  ${r.id}  ${r.name}`);
  for (const p of r.problems) console.log(`        ${p}`);
}
console.log(`\n${results.length - failed} of ${results.length} checks ok; ${failed} failed.`);
process.exit(failed ? 1 : 0);
