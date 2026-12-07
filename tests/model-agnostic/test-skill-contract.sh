#!/usr/bin/env bash
# Structural checks for the model-agnostic execution contract.
set -u

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
CONTRACT="$REPO_ROOT/skills/using-superpowers/references/execution-contract.md"
TARGET="${1:-}"

PASSES=0
FAILURES=0
pass() { echo "  [PASS] $1"; PASSES=$((PASSES + 1)); }
fail() { echo "  [FAIL] $1"; FAILURES=$((FAILURES + 1)); }

check_contract() {
  echo "execution-contract"
  if [ -f "$CONTRACT" ]; then pass "contract file exists"; else fail "contract file exists"; return; fi
  local lines
  lines=$(awk 'END { print NR }' "$CONTRACT")
  if [ "$lines" -lt 120 ]; then pass "contract under 120 lines ($lines)"; else fail "contract under 120 lines ($lines)"; fi
  for n in 1 2 3 4 5 6 7 8; do
    if grep -qE "^${n}\. " "$CONTRACT"; then pass "contract rule $n"; else fail "contract rule $n"; fi
  done
  for phrase in "Skill first." "Phases are gates, not suggestions." "One question per message" "A plan is not a design" "Checklists without TodoWrite" "No implementation before the gate" "Self-check before every send:" "Harness capability fallbacks."; do
    if grep -qF "$phrase" "$CONTRACT"; then pass "contract contains: $phrase"; else fail "contract contains: $phrase"; fi
  done
}

check_skill() {
  local name="$1"
  local file="$REPO_ROOT/skills/$name/SKILL.md"
  echo "$name protocol"
  if [ ! -f "$file" ]; then fail "SKILL.md exists for $name"; return; fi
  for heading in "## Protocol" "Entry gate:" "Exit gate:" "Tool fallbacks:" "Anti-patterns (STOP):"; do
    if grep -qF "$heading" "$file"; then pass "$name has $heading"; else fail "$name has $heading"; fi
  done
  local protocol_lines
  protocol_lines=$(awk '/^## Protocol$/{f=1;next} f&&/^## /{exit} f{n++} END{print n+0}' "$file")
  if [ "$protocol_lines" -lt 45 ]; then pass "$name Protocol under 45 lines ($protocol_lines)"; else fail "$name Protocol under 45 lines ($protocol_lines)"; fi
}

check_bootstrap() {
  echo "using-superpowers bootstrap"
  local file="$REPO_ROOT/skills/using-superpowers/SKILL.md"
  for phrase in "## Execution Contract" "execution-contract.md" "One question per message" "AskUserQuestion"; do
    if grep -qF "$phrase" "$file"; then pass "bootstrap contains: $phrase"; else fail "bootstrap contains: $phrase"; fi
  done
}

CORE_SKILLS=(brainstorming writing-plans executing-plans test-driven-development systematic-debugging verification-before-completion)

case "$TARGET" in
  contract) check_contract ;;
  using-superpowers) check_bootstrap ;;
  "")
    check_contract
    check_bootstrap
    for s in "${CORE_SKILLS[@]}"; do check_skill "$s"; done
    ;;
  *) check_skill "$TARGET" ;;
esac

echo
echo "Passed: $PASSES  Failed: $FAILURES"
[ "$FAILURES" -eq 0 ]
