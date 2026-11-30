# LO3: techniques, criteria, results and evaluation

Requirement IDs: `docs/requirements.md`. Plan: `docs/test-approach.md` (LO1) and `docs/test-plan.md` (LO2). All fixtures use dummy addresses.
Tools: Vitest 5.1.0, `@vitest/coverage-v8` 5.1.0, Stryker 10.1.1 (`@stryker-mutator/vitest-runner`), fast-check 4.10.2. Runs on 2026-11-12.

How to reproduce: `npm test`, `npm run coverage`, `npm run trace`, `npm run mutation` (about 2 minutes), `node scripts/mutation-summary.mjs <report.json>`.

## 3.1 Range of techniques: planned vs implemented

"Planned" is the approach table in `docs/test-approach.md` section 1.3 and the plan table in `docs/test-plan.md` 2.1. Test counts are `it(...)` calls per file in the final suite (98 tests, 11 files, `docs/evidence/lo3-test-run.txt`).

| Technique | Planned | Implemented | Where | Status |
|---|---|---|---|---|
| Example-based black-box + boundary values | yes (F/unit) | yes | `tests/valuation.test.ts` (12), `tests/boundaries.test.ts` (26: format, address, proxy, prices, discovery, valuation boundaries), `tests/format.test.ts` (5) | Done; boundaries extended in LO3 after mutation run 1 |
| Equivalence classes on env input | yes (F/unit parsing) | yes | `tests/addresses.test.ts` (3), `tests/chains.test.ts` (5, RPC precedence classes) | Done |
| Negative / robustness tests | yes (R/unit) | yes | `tests/proxy.test.ts` (6), `tests/boundaries.test.ts` (RR-1/RR-4 block) | Done; KB-1 found and fixed test-first (`docs/known-bugs.md`) |
| Test doubles for viem, `fetch` | yes (F/integration) | yes | `tests/portfolio.test.ts` (19), `tests/prices.test.ts` (5), `tests/discovery.test.ts` (10) | Done |
| Fault injection per failure source | yes (R/integration) | yes | `tests/portfolio.test.ts` describe "RR-3 partial failure" (5 sources) + discovery/prices error tests | Done |
| Route-level test | yes (F/system) | yes | `tests/route.test.ts` (3) | Done (handler called directly) |
| Timing threshold | yes (Q/unit) | yes | `tests/valuation.test.ts` QR-2 | Done |
| Property-based testing | mentioned as an option in 1.4 | yes | `tests/valuation.property.test.ts` (4 properties, 100 random cases each by default) | New in LO3 |
| Structural coverage (statement, branch) | implied by LO2 2.3 | yes | `vitest.config.mts` coverage block, `docs/evidence/lo3-coverage.txt` | Done |
| Mutation testing | named as needed in 1.4 and 2.4 | yes | `stryker.config.json`, `docs/evidence/lo3-mutation-*` | New in LO3 |
| Component rendering tests | yes (F/system, FR-10) | **no** | none | Gap: no component test setup; left to LO5 review |
| Manual timing of a live refresh | yes (Q/system, QR-1) | **no** | none | Gap: needs real addresses and live RPCs; not run |
| Secrets / `server-only` search | yes (R/system, RR-5) | **no** | none | Planned for LO5 |

Traceability (`docs/evidence/lo3-traceability.txt`): 16 of 19 requirements have an automated test; FR-10, LR-2 and RR-5 do not (same three as the table above).

## 3.2 Criteria: why each adequacy criterion suits each technique

| Technique | Adequacy criterion | Why this criterion |
|---|---|---|
| Example/boundary tests on pure logic (`valuation.ts`, `format.ts`) | Statement + branch coverage, then mutation score | Pure functions have many branches (price precedence, trust, sign); branch coverage shows each decision was taken both ways. It cannot show the assertions are strong, so mutation score checks that a changed operator or boundary fails some test. |
| Equivalence classes / negative tests (`addresses.ts`, `proxy.ts`) | Requirement coverage (`npm run trace`) and branch coverage; mutation score | Each class (valid, duplicate, labelled, empty, malformed) maps to a branch; mutants such as removing `trim` or flipping `&&` show whether a class was really distinguished. |
| Test doubles / fault injection (`portfolio.ts`, `prices.ts`, `discovery.ts`) | Branch coverage of error paths; one test per failure source (RR-3); mutation score | Failure handling is only visible in `errors`, so coverage of each `catch` is the minimum. Mutation score is the check on oracle strength, but it is limited by the double (see 3.4). |
| Property-based tests | Mutants killed beyond the example tests | The criterion is not the number of generated cases but whether random inputs expose behaviours that the examples missed. In run 1 the property file already existed, so its marginal effect was not measured separately (a limitation). |
| Timing threshold (QR-2) | Pass/fail against the 50 ms limit | The requirement is itself a threshold, so the threshold is the criterion. It does not measure real-world speed. |
| Whole suite | Mutation score as yield estimate (mutants killed / valid mutants) | Coverage says what ran; mutation score says how much of what ran is checked, so it is the closest available measure of "yield" (faults the suite can detect). Mutants are artificial, so the score estimates detection of small syntactic faults, not of all real faults. |

## 3.3 Results

| Result | File |
|---|---|
| Test run, final suite: 11 files, 98 passed, 0 failed | `docs/evidence/lo3-test-run.txt` |
| Coverage (text) and per-file JSON | `docs/evidence/lo3-coverage.txt`, `docs/evidence/lo3-coverage-summary.json` |
| Requirement traceability | `docs/evidence/lo3-traceability.txt` |
| Mutation run 1 (baseline, 705 mutants) | `docs/evidence/lo3-mutation-run-1.txt`, `.json` |
| Mutation run 2 (final, after new tests) | `docs/evidence/lo3-mutation-run-2.txt`, `.json`; HTML report regenerated by `npm run mutation` in `reports/mutation/mutation.html` (git-ignored) |
| Per-file mutation table, run 1 and run 2 | `docs/evidence/lo3-mutation-summary.txt` |
| Failing run recorded before a test fix | `docs/evidence/lo3-failing-run-addresses-whitespace.txt` |

Headline numbers:

| Measure | LO2 baseline (`docs/evidence/lo2-coverage.txt`) | LO3 final |
|---|---|---|
| Tests | 43 | 98 |
| Statements | 87.82% | 99.71% (344/345) |
| Branches | 76.21% | 98.37% (182/185) |
| Functions | 91.86% | 100% (86/86) |
| Lines | 89.32% | 100% (281/281) |
| Mutation score | not measured | run 1: 70.24% (491 killed, 198 survived, 10 no coverage); run 2: 94.23% (604 killed, 37 survived, 0 no coverage) |

## 3.4 Evaluation: criteria applied, with numbers

**Mutation scope.** Stryker mutates `valuation.ts` (lines 84-181 only), `format.ts`, `addresses.ts`, `chains.ts` (`rpcUrlFor`, lines 131-140), `discovery.ts`, `prices.ts`, `portfolio.ts`, `proxy.ts` and `route.ts`. Run 1 mutated all of `valuation.ts`; between the runs I excluded lines 1-83, the default symbol lists and type declarations, because string-literal mutants of a data list (44 of the 198 survivors) test the list contents, not logic. Like-for-like on the run 2 scope, run 1 scored 74.41% (477 killed, 154 survived, 10 no coverage), so the comparable improvement is 74.41% to 94.23%, not 70.24% to 94.23%. Excluded: `useLocalStorage.ts`, `types.ts`, components, pages (no tests, LO5).

Per-file mutation score (run 1 on the same scope, then run 2; from `lo3-mutation-summary.txt`):

| File | Run 1 | Run 2 | Survivors left |
|---|---|---|---|
| `valuation.ts` (84-181) | 80.00% | 99.20% | 1 |
| `format.ts` | 87.69% | 96.92% | 2 |
| `addresses.ts` | 77.42% | 100% | 0 |
| `proxy.ts` | 78.05% | 97.56% | 1 |
| `prices.ts` | 88.89% | 100% | 0 |
| `discovery.ts` | 84.85% | 98.48% | 1 |
| `chains.ts` (`rpcUrlFor`) | 100% | 100% | 0 |
| `route.ts` | 100% | 100% | 0 |
| `portfolio.ts` | 62.08% (10 mutants had no coverage) | 88.10% | 32 |
| **Total** | **74.41%** | **94.23%** | **37** |

**What the first run found.** Coverage in LO2 was 87.82% statements, yet 154 mutants survived in the valuation, format, parsing and proxy code. Examples of faults the LO2 suite did not detect:
- `valuation.ts`: changing the ETH-equivalent formula (`value / ethPrice`), the stable test for untrusted priced tokens, or the manual-assets total (`+` to `-`).
- `format.ts`: `<` to `<=` at the 0.01, 0.0001, 60 s, 60 min and 48 h thresholds.
- `addresses.ts`: dropping `trim`, label colons, or the strict-checksum option.
- `proxy.ts`: accepting any username with the right password, or a non-`Basic` scheme.
- `portfolio.ts`: wrong health-factor handling, the 1 hour metadata cache boundary, and the low-confidence price boundary.
Each was turned into a test (`tests/boundaries.test.ts`, the block "LO3 additional behaviour" in `tests/portfolio.test.ts`).

**Remaining 37 survivors (reviewed from `lo3-mutation-run-2.json`).**
- Equivalent mutants, cannot be killed: `format.ts` line 19 (`abs > 1000` and `abs > 1` give identical output at the exact boundary because the value is a whole number), `proxy.ts` line 9 and `discovery.ts` line 52 (a replaced fallback value that is never used differently).
- Limited by the mock: `portfolio.ts` lines 16, 20, 24 (`parseAbi` arrays replaced by `[]`) survive because the viem double ignores the ABI; `portfolio.ts` 145, 253, 254, 281 similar. The test therefore cannot detect a wrong ABI. This is the integration limit noted in `docs/test-approach.md` 1.4.
- Real gaps (assertions too weak): `portfolio.ts` 185 (`trusted: true` for lending positions), 206 (id when no market), 70, 81, 229-239 (health factor pair bookkeeping), 272, 322 (debt token order and zero filter) and `valuation.ts` 168 (one conditional in `ethAmount`). I did not close these in LO3; they are input for LO4 (4.1, 4.4).
- `portfolio.ts` lines 52, 99 and 100 (initial or fallback arrays replaced by a string) survive because the result is later filtered by address, which hides the change. I count them as equivalent at the API level.

**Interpretation.** Statement coverage of 99.71% and a mutation score of 94.23% measure different things. The gap is almost all in `portfolio.ts` (88.10%), the file with the most mocked behaviour, where coverage said 96.83% in LO2 and 99.36% now. A high mutation score on the mocked file says our code handles what the double returns; it does not say the real chains return that. Real RPC behaviour, DefiLlama responses, FR-10, LR-2, RR-5 and the live QR-1 duration have no measure at all (LO4).

**Defects and test faults found during LO3.**
- One test failed on its first run: `tests/boundaries.test.ts`, address parsing with a space before the colon. Diagnosis: test wrong (the requirement is `address[:label]`, FR-6; whitespace is trimmed around the entry, not between address and colon). Fixed the test fixture, no code change; failing output saved in `docs/evidence/lo3-failing-run-addresses-whitespace.txt`. The failing run was saved before the fix (failure first, then fix).
- No application code bug was found by the LO3 tests. KB-1 (LO1) remains the only found-and-fixed defect.

**Threats to these numbers.**
- Stryker excludes mutants that fail to compile (6 in `format.ts`), and "killed" includes 2 timeouts.
- Mutation score depends on the mutator set and on which lines I included. I narrowed scope once (valuation constants), which I report above rather than hiding.
- Coverage is measured on mocked integration tests (see LO2 2.4).
- Property tests use random inputs, so a failing seed would need to be saved. All runs passed, so no seed is recorded.
