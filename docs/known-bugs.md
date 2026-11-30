# Known bugs

## KB-1: proxy crashes on invalid base64 Authorization header (RR-4)

- **Test:** `tests/proxy.test.ts`, "returns 401 for invalid base64" (was `it.fails` while the bug was open; now a normal regression test).
- **Failing run:** `docs/evidence/rr-4-proxy-invalid-base64-failing-run.txt` (1 failed, 5 passed; `InvalidCharacterError` from `atob`).
  The failing run was captured retrospectively: the test was first written as `it.fails`, then temporarily switched to `it` to record the failure. No code was changed in between.
- **Diagnosis:** real code bug. The expectation is right: requirements RR-1/RR-4 say malformed credentials get 401. `src/proxy.ts` calls `atob(encoded)` unguarded, so the request throws instead of returning 401.
- **Status:** fixed. The fix was deferred until after the LO1 commit so it could be done test-first, in its own commit, as evidence for LO2/LO3 and 4.3.
- **Fix:** `src/proxy.ts` wraps `atob` in try/catch and falls through to the 401 response. The test body is unchanged; only `.fails` was removed.
- **Passing run:** `docs/evidence/rr-4-proxy-invalid-base64-passing-run.txt` (21 passed, 0 failed).
- **Counts as:** found-then-fixed defect for 4.3 and the test plan's effectiveness (LO2/LO3). It was a gap for 4.1 until fixed.

## KB-2: proxy accepted a no-colon Basic header equal to username plus one character (RR-4)

- **Found by:** LO5 review (`docs/lo5-review.md`, finding F-2), by reading `src/proxy.ts`.
- **Test:** `tests/proxy.test.ts`, "returns 401 for a no-colon header even if it equals username plus password".
- **Failing run:** `docs/evidence/lo5-kb2-proxy-no-colon-failing-run.txt` (1 failed, 6 passed; status 200 instead of 401). Saved before any code change.
- **Diagnosis:** real code bug. `indexOf(":")` returned -1, so `slice(0, -1)` was compared to the username and `slice(0)` to the password. With `APP_PASSWORD="adminX"`, `btoa("adminX")` authenticated. The attacker still needs the password, so severity is low.
- **Fix:** `src/proxy.ts` requires `separator >= 0`. Test unchanged.
- **Passing run:** `docs/evidence/lo5-kb2-proxy-no-colon-passing-run.txt` (99 passed, 0 failed).
- **Counts as:** bug found in review (5.1) and fixed (4.3).
