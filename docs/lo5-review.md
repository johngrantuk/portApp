# LO5: reviews, inspections, automated testing

Requirement IDs: `docs/requirements.md`. Runs on 2026-11-12 (Vitest 5.1.0, Node 22 in CI, local Node 26.1). Fixtures use dummy addresses.

## 5.1 Review

**Selected code and why.** The UI and secrets requirements (FR-10, LR-2, RR-5) have no unit test before LO5 (`docs/lo4-limitations.md` 4.1), so a review is the check. Reviewed by me, one pass, reading the code against the checklist below:

| Code | Lines | Why selected |
|---|---|---|
| `src/components/AddressCard.tsx` | 129 | LR-2 lives here (debt and price-source labels) |
| `src/components/Dashboard.tsx` | 202 | FR-10: totals, errors, refresh |
| `src/proxy.ts`, `src/app/api/portfolio/route.ts` | 34, 14 | RR-1, RR-4, RR-5: the only code facing the network |
| `src/lib/server/*.ts`, `.gitignore`, `.env.example` | n/a | RR-5: where secrets are read and what is committed |

**Criteria (checklist).** Each item is Pass, Issue (finding id) or N/A.

| # | Criterion | Applies to | Result |
|---|---|---|---|
| C1 | Totals and per-address cards render from the API response only (no hidden state) | FR-10 | Pass. `Dashboard.tsx` derives `summary` from `snapshot` with `valuePortfolio`; cards take `ValuedAddress` props |
| C2 | Debt is visibly different from supply | LR-2 | Pass. "borrowed" badge, red value when negative (`AddressCard.tsx` `HoldingRow`) |
| C3 | Low-confidence prices are visibly different | LR-2 | Pass. `SOURCE_LABEL` shows "default price", "ETH price", "$1 peg" (amber) and "no price" (red) |
| C4 | Failure of a data source is shown, not swallowed | FR-10, RR-3 | Pass. `snapshot.errors` shown in a `<details>` block |
| C5 | Network failures in the client are handled with a readable message | FR-10 | **Issue F-3** |
| C6 | Async browser APIs handle rejection | FR-10 | **Issue F-4** |
| C7 | Secrets are read only in server code | RR-5 | Pass, automated: `scripts/check-secrets.mjs` RR-5.1, RR-5.2 |
| C8 | Secrets and real addresses are not committed | RR-5 | Pass, automated: RR-5.3 to RR-5.5 |
| C9 | The API does not return values that are meant to stay on the server | RR-5 | **Issue F-1** (requirement wording; resolved), then Pass by test |
| C10 | Malformed auth input cannot authenticate or crash | RR-1, RR-4 | **Issue F-2** (found, fixed) |

**Findings.**

| Id | Finding | Severity | Status |
|---|---|---|---|
| F-1 | RR-5 said addresses are "never sent to the browser", but `GET /api/portfolio` returns them and `AddressCard` shows them; `.env.example` says "the page shows your addresses". The requirement and the design disagreed. Diagnosis per `course/PROCESS.md`: the requirement was wrong, not the code. | Medium (documentation) | **Resolved by changing the requirement.** `docs/requirements.md` RR-5 now says addresses reach the browser only through `/api/portfolio`, protected by `APP_PASSWORD` when set. Residual limit (4.1): with no `APP_PASSWORD` they are public. New test `tests/portfolio.test.ts` "RR-5 secrets are not in the response" (key and password absent from the response even when an RPC error message contains the key URL); sanity run with the safeguard removed: `docs/evidence/lo5-rr5-response-leak-failing-run.txt` |
| F-2 | `src/proxy.ts`: a `Basic` header with no colon gave `indexOf(":") = -1`, so `slice(0, -1)` and `slice(0)` were compared. With `APP_PASSWORD="adminX"` the header `btoa("adminX")` returned 200. Needs the password, so not a bypass, but it violates RR-4 | Low | **Fixed.** Test `tests/proxy.test.ts` "returns 401 for a no-colon header even if it equals username plus password". Failing run `docs/evidence/lo5-kb2-proxy-no-colon-failing-run.txt` (1 failed, 6 passed), fix `separator >= 0 &&` in `src/proxy.ts`, passing run `docs/evidence/lo5-kb2-proxy-no-colon-passing-run.txt`. Recorded as KB-2 in `docs/known-bugs.md` |
| F-3 | `Dashboard.tsx` `refresh` calls `res.json()` before checking `res.ok`. A non-JSON error body (the proxy's plain-text 401, a platform 502 page) shows "Unexpected token…" instead of the status | Low | **Open**, not fixed: cosmetic, no requirement names it. Gap for 4.1 |
| F-4 | `AddressCard.tsx` `copy` awaits `navigator.clipboard.writeText` with no `catch` (rejects without permission or on insecure origins) and its `setTimeout` is never cleared | Low | **Open**, not fixed. Gap for 4.1 |

**Found by the pipeline (not the review).**

| Id | Finding | Status |
|---|---|---|
| F-5 | First GitHub run (`docs/evidence/lo5-github-run-46466223165.txt`) failed at the type check step: `LayoutProps` is a global type that Next generates into `.next/types/`, which exists after `next dev` locally but not on a fresh checkout. Local `ci:local` runs could not see it. Test-environment fault, not an application bug | Fixed (green run 3): `typecheck` is now `next typegen && tsc --noEmit` (`package.json`). Reproduced and checked with `.next/` removed: `docs/evidence/lo5-ci-typecheck-failure-fresh-checkout.txt`, `docs/evidence/lo5-ci-typecheck-fixed-fresh-checkout.txt`. |
| F-6 | Second GitHub run: `check:secrets` RR-5.4 failed because the saved output `docs/evidence/lo5-rr5-response-leak-failing-run.txt` contains the fake key URL from my RR-5 test. The file was untracked when I ran the pipeline locally, so only the committed tree showed it (second thing local runs missed). False positive of the check, not a leak | Fixed: the RR-5.4 pattern ignores keys starting `dummy` (`scripts/check-secrets.mjs`); a key-shaped string without that prefix is still flagged. Failing `docs/evidence/lo5-ci-secrets-false-positive-failing-run.txt`, fixed `docs/evidence/lo5-ci-secrets-false-positive-fixed-run.txt`. Limit: a real key that starts with "dummy" would be missed; RR-5.5 still scans for the actual values when `.env.local` exists |

**Not an issue (checked, and now tested).** Error text shown to the browser comes from `errorMessage` in `src/lib/server/portfolio.ts`, which uses viem's `shortMessage` (no RPC URL); Alchemy discovery errors only contain Alchemy's message. No `NEXT_PUBLIC_` variables exist. The only external link is DeBank, sent when clicked.

**Limits of this review.** One reviewer (the author), so no independent view; no rendering was looked at in a browser, only the JSX was read; the checklist was written by me before the review, so it checks what I already thought of.

Evidence: this file; `docs/known-bugs.md` (KB-2); `scripts/check-secrets.mjs` and its output in `docs/evidence/lo5-ci-passing-run.txt` (step `check:secrets`) and in `docs/evidence/lo5-ci-failing-run-secrets.txt` (check shown failing).

## 5.2 CI pipeline

`.github/workflows/ci.yml`: runs on push to `main`, on pull requests and on manual dispatch (`ubuntu-latest`, Node 22, `npm ci`). Steps in order, each a `package.json` script:

| Step | Script | Fails when |
|---|---|---|
| Lint | `npm run lint` (`eslint src tests scripts`) | any ESLint error (warnings do not fail; 2 remain in `scripts/lo4-report.mjs`) |
| Type check | `npm run typecheck` (`tsc --noEmit`) | any type error |
| Secrets boundary | `npm run check:secrets` | a RR-5 check fails |
| Traceability | `npm run trace` | never (report only; 17/19 requirements have a test) |
| Tests and coverage gate | `npm run coverage` | a test fails, or coverage is under 95% statements, 90% branches, 95% functions, 95% lines (`vitest.config.mts`) |

The coverage report is uploaded as an artefact. **Not in CI:** mutation testing (`npm run mutation`, minutes long, run by hand in LO3/LO4), the QR-2 sampling (`npm run perf`) and `next build`. **Hosted runs:** run 1 failed at type check (F-5), a later run failed at the secrets step (F-6), and run 3 passed all steps (`docs/evidence/lo5-github-run-46467997065.txt`).

## 5.3 Tests embedded in the pipeline

The `coverage` step runs all of `tests/*.test.ts` (101 tests, 12 files: unit `valuation`, `format`, `addresses`, `proxy`; integration `portfolio`, `prices`, `discovery`, `chains`; system `route`; property tests; and the new `tests/secrets.test.ts` for RR-5). The thresholds are the LO4 targets (`docs/lo4-targets.json`), so a drop in coverage fails the build. The mutation target (90%) is not enforced. The suite has one unexplained flake in 120 runs (`docs/lo4-limitations.md` 4.1), so a red CI run could in principle be that flake.

## 5.4 Evidence the pipeline works

`npm run ci:local` (`scripts/ci-local.sh`) runs the same five scripts in the same order as the workflow, stops at the first failure and prints `PIPELINE PASSED` or `PIPELINE FAILED at <step>`. Recorded runs:

| Run | File | Result |
|---|---|---|
| Clean tree | `docs/evidence/lo5-ci-passing-run.txt` | `PIPELINE PASSED`; 101 tests passed, coverage 99.71 / 98.38 / 100 / 100 %, 17/19 requirements traced |
| Deliberate failure A: password comparison in `src/proxy.ts` inverted (`===` to `!==`), then reverted | `docs/evidence/lo5-ci-failing-run-tests.txt` | `PIPELINE FAILED at coverage`; 4 tests failed (RR-1) |
| Deliberate failure B: temporary client file `src/components/Leak.tsx` reading `process.env.APP_PASSWORD`, then removed | `docs/evidence/lo5-ci-failing-run-secrets.txt` | `PIPELINE FAILED at check:secrets`; RR-5.1 failed |
| Hosted run 1 (unplanned): `.github/workflows/ci.yml` on a pull request, commit `16d7784` | `docs/evidence/lo5-github-run-46466223165.txt` | Failed at type check (F-5); later steps skipped; diagnosed and fixed locally |
| Hosted run 3: same workflow, commit `148d0a2` | `docs/evidence/lo5-github-run-46467997065.txt` | Success: all five steps passed, including secrets, traceability and the coverage-gated tests |

**Limit.** The deliberate failures A and B are local runs of the same scripts; no hosted run was deliberately broken. The two hosted failures (F-5, F-6) were real faults found by the pipeline, each fixed and followed by a green run. To go further: push failure A to a branch and save the red hosted run.
