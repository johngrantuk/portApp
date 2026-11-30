#!/bin/sh
# LO5 5.4: run the same steps as .github/workflows/ci.yml, in the same order, stopping at the first failure.
# Prints one PASS/FAIL line per step and the exit status of the pipeline.
steps="lint typecheck check:secrets trace coverage"
for s in $steps; do
  echo "::: step: npm run $s"
  if npm run "$s" --silent; then echo "::: PASS $s"; else echo "::: FAIL $s"; echo "::: PIPELINE FAILED at $s"; exit 1; fi
done
echo "::: PIPELINE PASSED"
