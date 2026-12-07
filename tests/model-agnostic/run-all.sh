#!/usr/bin/env bash
set -u

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
FAILED=0

run() {
  echo
  echo "== $* =="
  if "$@"; then
    echo "ok"
  else
    echo "FAILED"
    FAILED=1
  fi
}

run bash "$SCRIPT_DIR/test-skill-contract.sh"
run bash "$SCRIPT_DIR/test-skill-descriptions.sh"
run bash "$SCRIPT_DIR/test-bootstrap.sh"
run node --test "$SCRIPT_DIR/test-eval-checks.mjs"
run node --test "$SCRIPT_DIR/test-scenario-runner.mjs"
run node --test "$SCRIPT_DIR/test-compare-results.mjs"
run powershell -ExecutionPolicy Bypass -File "$SCRIPT_DIR/test-sync-local.ps1"

echo
if [ "$FAILED" -eq 0 ]; then echo "All model-agnostic tests passed"; else echo "Some tests failed"; fi
exit "$FAILED"
