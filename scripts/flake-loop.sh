#!/bin/sh
# LO4 4.3: run the suite N times (default 20); print one PASS/FAIL line per run.
# Output of each failing run is appended to docs/evidence/lo4-flaky-failing-runs.txt.
N=${1:-20}
i=1
while [ "$i" -le "$N" ]; do
  if npx vitest run > /tmp/flake-run.txt 2>&1; then echo "run $i PASS"; else
    echo "run $i FAIL"; { echo "=== run $i ==="; cat /tmp/flake-run.txt; } >> docs/evidence/lo4-flaky-failing-runs.txt; fi
  i=$((i+1))
done
