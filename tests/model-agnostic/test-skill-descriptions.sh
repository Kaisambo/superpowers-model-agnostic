#!/usr/bin/env bash
set -u

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
FAILURES=0

for name in using-superpowers brainstorming writing-plans executing-plans test-driven-development systematic-debugging verification-before-completion; do
  file="$REPO_ROOT/skills/$name/SKILL.md"
  description="$(awk 'NR==1 && $0!="---"{exit} NR>1 && $0=="---"{exit} NR>1{print}' "$file" | awk '/^description:/{sub(/^description:[ ]*/,""); print}')"
  if printf '%s' "$description" | grep -qE '^(Invoke|MUST invoke)'; then
    echo "  [PASS] $name description starts with a trigger"
  else
    echo "  [FAIL] $name description starts with a trigger (got: ${description:0:60})"
    FAILURES=$((FAILURES + 1))
  fi
done

echo
echo "Failed: $FAILURES"
[ "$FAILURES" -eq 0 ]
