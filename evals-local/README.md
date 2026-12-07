# Local model-agnostic evals

Deterministic and live checks that the six core skills trigger the same way in
Claude Code regardless of the model behind it. All commands run from the
repository root.

## Usage

- `node evals-local/run-scenarios.mjs --list` — print `id`, profile, and prompt
  for all six scenarios.
- `node evals-local/run-scenarios.mjs --dry-run` — replay the checked-in
  fixtures through the checks. This is the structural suite; it needs no model.
- `node evals-local/run-scenarios.mjs --dry-run --json` — same, machine-readable.
- `node evals-local/run-scenarios.mjs --all` — run every scenario against the
  live harness for its profile.
- `node evals-local/run-scenarios.mjs --scenario <id>` — run one scenario:
  `new-feature`, `ambiguous`, `trivial`, `bug`, `plan-exec`, `completion`.
- `node evals-local/run-scenarios.mjs --profile <id>` — override the scenario's
  profile: `claude-active` or `gpt-codex`.
- `node evals-local/run-scenarios.mjs --json` — print the result array as JSON
  instead of `PASS`/`FAIL` lines.
- `node evals-local/run-scenarios.mjs --repo <path>` — point generated
  workspace commands at another checkout.

Live runs write only under `evals-local/tmp/`; saved baselines live in
`evals-local/results/`. Both directories are git-ignored.

## Profiles

`claude-active` runs the locally installed `claude` CLI and inherits the
provider from the shell it is started in. To evaluate an OpenAI model, start
Claude Code from a Tokenicode-launched session first: the nested `claude`
inherits `ANTHROPIC_BASE_URL` and the provider credentials from that
environment. The GPT eval must run inside such a session.

`gpt-codex` is optional and uses the Codex CLI path recorded in
`profiles.json`.

## Status in this branch

The live behavioral eval is deferred: the auto-mode classifier blocks
`--dangerously-skip-permissions`, so a nested `claude` cannot run unattended
from this session. Run it manually from a Tokenicode-launched session. The
structural suite runs with:

```bash
bash tests/model-agnostic/run-all.sh
```
