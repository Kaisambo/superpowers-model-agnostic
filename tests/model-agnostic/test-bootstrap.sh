#!/usr/bin/env bash
set -u

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
SNIPPET="$REPO_ROOT/docs/install/instruction-snippet.md"
PASSES=0
FAILURES=0
pass() { echo "  [PASS] $1"; PASSES=$((PASSES + 1)); }
fail() { echo "  [FAIL] $1"; FAILURES=$((FAILURES + 1)); }

echo "session-start output"
hook_output="$(CLAUDE_PLUGIN_ROOT="$REPO_ROOT" bash "$REPO_ROOT/hooks/session-start" 2>&1)"
for phrase in "Execution Contract" "One question per message" "execution-contract.md"; do
  if printf '%s' "$hook_output" | grep -qF "$phrase"; then pass "hook carries: $phrase"; else fail "hook carries: $phrase"; fi
done

echo "install snippet"
if [ -f "$SNIPPET" ]; then pass "snippet exists"; else fail "snippet exists"; fi
for phrase in "## Superpowers" "One question per message" "Do not write code" 'Keep a visible `[x]`/`[ ]` checklist' "run the verification command"; do
  if grep -qF "$phrase" "$SNIPPET"; then pass "snippet contains: $phrase"; else fail "snippet contains: $phrase"; fi
done

echo
echo "Passed: $PASSES  Failed: $FAILURES"
[ "$FAILURES" -eq 0 ]
