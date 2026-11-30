# LO4: limitations, targets and statistics

Requirement IDs: `docs/requirements.md`. Earlier LOs: `docs/test-plan.md` (LO2), `docs/lo3-techniques.md` (LO3). All fixtures use dummy addresses. Runs on 2026-11-12.

Reproduce: `npm run coverage`, `npm run mutation`, `npm run perf`, `./scripts/flake-loop.sh 100`, then
`node scripts/lo4-report.mjs <coverage-summary.json> <mutation.json> <qr2-samples.json> <flake-runs.txt>`.
Machine-readable inputs: `docs/lo4-targets.json` (targets and motivation) and `docs/lo4-survivors.json` (classification of each surviving mutant).
Combined result: `docs/evidence/lo4-targets-vs-actual.txt`.

## 4.1 Gaps and omissions

| Gap | Affects | Why it is left | Evidence |
|---|---|---|---|
| No component or UI tests | FR-10, LR-2 | No component test setup; LO5 review is the planned substitute | `docs/evidence/lo4-traceability.txt` (16/19 requirements tested) |
| No secrets / `server-only` check | RR-5 | Planned for LO5 | same |
| Live refresh duration never measured | QR-1 | Needs real addresses and public RPCs, so it is not reproducible. The existing test only checks the declared `maxDuration` | `docs/test-plan.md` 2.1 |
| Mocked viem and `fetch` | FR-7, FR-8, RR-3 | Real Aave contracts, RPC batch limits and DefiLlama responses are never exercised. 9 surviving mutants exist only because the double ignores ABIs and call arguments | `docs/lo4-survivors.json` (category `mock-limited`) |
| Weak assertions in `portfolio.ts` | FR-7 | 19 surviving mutants are real gaps: health-factor and debt-pair bookkeeping (lines 70, 81, 229-239), debt token order (272, 322), `trusted` for lending positions (185), position id (206), price key list (62, 64), one conditional in `valuation.ts` 168 | `docs/evidence/lo4-mutation-run-3.json`, `docs/lo4-survivors.json` |
| Possible flaky test, cause unknown | whole suite | 1 failure in 120 recorded runs (run 5 of the first 20). Its output was not saved, so the cause is not diagnosed. Candidates: the 50 ms QR-2 threshold under load, or a random property-test case | `docs/evidence/lo4-flake-runs-all.txt` |
| Mutation scope excludes `useLocalStorage.ts`, components, pages, the first 83 lines of `valuation.ts` (data lists) and most of `chains.ts` | various | No tests for the first three; list-literal mutants test data not logic | `stryker.config.json` |
| Mutants are artificial small faults | all mutation numbers | A high score does not show that design faults or missing requirements are covered | `docs/lo3-techniques.md` "Threats" |
| Authentication gaps not tested | RR-1 | Constant-time compare and brute-force limits are not required or tested | `docs/requirements.md` |

Process gaps (honest list): the failing output of the first `portfolio.test.ts` run in LO2 and of the flaky run above were not saved.

## 4.2 Target levels, with motivation

Full table with motivation text: `docs/lo4-targets.json`.

| Measure | Target | Motivation |
|---|---|---|
| Statement / function / line coverage (scope `src/lib`, `src/proxy.ts`, `src/app/api`) | 95% | Small code base (345 statements), so near-complete coverage is cheap. 100% is not required because single defensive branches are not worth a contrived test. |
| Branch coverage | 90% | Branches are where error handling hides (RR-3); a little lower than statements because some branches are unreachable with the doubles. |
| Mutation score, overall | 90% | In LO3 statement coverage was 87.8% while the like-for-like mutation score was 74.4%: coverage overstates quality, so the oracle-strength target is the one that matters. |
| Mutation score, pure logic (`valuation`, `format`, `addresses`, `proxy`, `prices`) | 95% | No mocking limit, so survivors there are either equivalent or weak tests. |
| Mutation score, `portfolio.ts` | 90% | Holds the money logic (merged debt, health factor) so it is held to a high bar although the viem double limits it. |
| Requirements with an automated test | 100% | A requirement with no test and no manual check is an unmeasured risk. |
| QR-2 valuation time, p99 of 200 samples | 25 ms (requirement: 50 ms) | Half the limit leaves headroom for a slower machine. |
| QR-1 live refresh | 30 s (requirement: 60 s) | Half of `maxDuration`. Not measured. |
| Flaky failures | 0 in 100 runs | The suite has a timing assertion and random tests; 0 in 100 runs bounds the flake rate under about 3% (rule of three). |

## 4.3 Actual vs target, and the variances

Source: `docs/evidence/lo4-targets-vs-actual.txt` (inputs: `docs/evidence/lo4-coverage-summary.json`, `lo4-mutation-run-3.json`, `lo4-qr2-samples.json`, `lo4-flake-runs-all.txt`). The suite at the time of the run: 98 tests, all passing (`docs/evidence/lo4-coverage.txt`).

| Measure | Target | Actual | Result |
|---|---|---|---|
| Statements / branches / functions / lines | 95 / 90 / 95 / 95% | 99.71 / 98.37 / 100 / 100% | Met |
| Mutation score overall | 90% | 94.23% (604 of 641) | Met |
| Mutation, pure logic files | 95% | 99.20 (`valuation`), 96.92 (`format`), 100 (`addresses`), 97.56 (`proxy`), 100 (`prices`) | Met |
| Mutation, `portfolio.ts` | 90% | 88.10% | **Missed** by 1.9 points (6 mutants) |
| Requirements with a test | 100% | 16 of 19 (84%) | **Missed** (FR-10, LR-2, RR-5) |
| QR-2 p99 | 25 ms | 0.68 ms (mean 0.167, sd 0.102, max 0.934, n = 200) | Met, 37x headroom |
| QR-1 | 30 s | not measured | **Gap** |
| Flaky failures | 0 in 100 runs | 1 in 120 | **Missed** |

Variances:
- `portfolio.ts` misses because 18 of its 32 survivors are real assertion gaps and 9 more come from the viem double ignoring ABIs and arguments. Only the first kind can be fixed by writing tests; the second needs a stricter double.
- Requirement coverage misses by design: the three requirements are UI and secrets requirements, assigned to LO5 review.
- Coverage targets were met with large margin, so they were set too low to discriminate. Coverage (99.71%) and mutation score (94.23%) differ by 5.5 points, which is the part of the code that runs but is not checked.
- QR-2 is far below its limit (0.68 ms vs 25 ms). The 50 ms threshold in the test therefore only catches gross regressions, as noted in LO2 2.2.
- Flake: 1 of 120 gives a Wilson 95% interval of 0.15% to 4.57%, so the true rate is not shown to be zero, and not shown to be above 5%.

Note: the flake loop also had 40 further runs with 0 failures that were not recorded to a file, so they are not counted. The QR-2 sampling file `tests/perf/qr2-sample.perf.ts` has its own config (`vitest.perf.config.mts`, `npm run perf`, `docs/evidence/lo4-perf-run.txt`) and is not part of `npm test`.

## 4.4 What is needed to reach or exceed targets; statistics

Source: bottom of `docs/evidence/lo4-targets-vs-actual.txt`.

**Statistics used.**
- Mutation score as estimator of fault detection: 604 of 641 mutants killed, 94.23%, Wilson 95% interval [92.15%, 95.78%]. Interpretation: if mutants are representative of small faults, the suite detects between 92% and 96% of them. The interval treats mutants as independent, which they are not (many are on the same line), so the true interval is wider.
- Survivors classified (`docs/lo4-survivors.json`): 9 equivalent (cannot be killed), 9 mock-limited, 19 real gaps. Excluding equivalents the score is 95.57%.
- Residual-fault estimate: about 28 of 641 mutants (4.4%), the real gaps plus the mock-limited ones, would pass the suite. This is an estimate for small syntactic faults only, not for design faults or for the untested UI and secrets code.
- Timing: 200 samples of QR-2 give mean 0.167 ms, sd 0.102, p99 0.684 ms; the distribution is right-skewed, so p99 and max are quoted rather than the mean alone.
- Flake rate: 1 of 120 runs, Wilson 95% interval [0.15%, 4.57%].

**What would be needed.**
| Goal | Work | Size |
|---|---|---|
| `portfolio.ts` at 90% mutation | Add assertions for health-factor pairs, debt token order, `trusted` on lending positions, position id and price key list | Kill 6 of the 18 real-gap mutants; one test per line group |
| Overall above 95% | The same tests kill up to 19 real gaps: 94.23% to about 97% | Small |
| Kill mock-limited mutants | A double that validates the ABI and call arguments (or a recorded real response) | Medium; changes the double, not the code |
| FR-10, LR-2 | Component test setup (jsdom + testing library) or the LO5 checklist review | Medium |
| RR-5 | Search for secrets and `server-only` imports, ideally a CI step | Small, LO5 |
| QR-1 | Time a live refresh several times with real addresses kept in `.env.local`, report mean and max | Small, needs network |
| Flaky run | Run the loop with output saved (`scripts/flake-loop.sh` now saves failing runs to `docs/evidence/lo4-flaky-failing-runs.txt`) and diagnose per `course/PROCESS.md` "When a test fails" | Small |
| Beyond mutants of syntax | Differential testing against a real chain fork or recorded RPC responses | Large; out of scope for this course |

Not done in LO4: the gaps above are documented, not closed, so the actual-vs-target comparison stays honest. Closing the `portfolio.ts` gaps would be new tests and a new mutation run.
