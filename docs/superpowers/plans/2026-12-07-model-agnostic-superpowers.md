# Model-Agnostic Superpowers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Claude Code running an OpenAI model follow the same Superpowers process as Claude and DeepSeek by adding a portable execution contract, a protocol header around the six core skills, a bootstrap that survives the Tokenicode bridge, and an automatic eval contour. Codex CLI is out of scope.

**Architecture:** The repository stays the single source of truth. A new `execution-contract.md` plus a compact contract in `using-superpowers` supplies model-agnostic rules and tool fallbacks. Each core skill gets a `## Protocol` header with an entry gate, numbered steps, an exit gate, tool fallbacks, and anti-patterns; the existing v7 body remains as guidance. A zero-dependency Node eval runner normalizes Claude Code transcripts, applies deterministic checks to six scenarios, and compares the OpenAI run against the Claude and DeepSeek baselines. `sync-local.ps1` deploys the repo to the running Claude Code copies with hash verification.

**Tech Stack:** Markdown skills, Bash structural tests, Node 22 ESM (built-in `node:test`, `node:child_process`, `node:fs`), PowerShell 5.1 for local sync, Claude Code CLI 2.1.337+ with an Anthropic, DeepSeek, or Tokenicode/OpenAI provider.

**Spec:** `docs/superpowers/specs/2026-12-07-model-agnostic-superpowers-design.md`

## Global Constraints

- This is a local fork. Do not open an upstream PR and do not target `obra/superpowers` `dev`.
- Skill and contract text stays in English, matching the rest of the repository.
- Zero new runtime dependencies. The eval runner uses only Node built-ins; tests use Bash and Node built-ins.
- The full contract stays under 120 lines. Each protocol header stays under 45 lines.
- Never edit `~/.claude/skills` or `~/.claude/plugins/superpowers` by hand. Deploy only with `scripts/sync-local.ps1`.
- Behavioral eval commands may write only inside `evals-local/tmp/` or a disposable `git worktree`. Never run them against the user's working directory. The `claude-active` profile uses `--dangerously-skip-permissions` because headless tool use otherwise prompts; run it only with the disposable temp workspace as cwd.
- Acceptance target is Claude Code with an OpenAI model through the Tokenicode bridge. Codex CLI is optional and not part of acceptance. Run the GPT eval from a Claude Code session launched by Tokenicode so the nested `claude` inherits `ANTHROPIC_BASE_URL` and the provider auth.
- Every task ends with its tests passing and a commit. Commit messages use `feat:`, `test:`, `docs:`, or `chore:`.
- No placeholders: no `TBD`, `TODO`, `implement later`, `add error handling`, or `similar to Task N`.

---

## File Structure

Create:

```text
evals-local/lib/normalize.mjs
evals-local/lib/checks.mjs
evals-local/lib/compare.mjs
evals-local/profiles.json
evals-local/scenarios/new-feature.json
evals-local/scenarios/ambiguous.json
evals-local/scenarios/trivial.json
evals-local/scenarios/bug.json
evals-local/scenarios/plan-exec.json
evals-local/scenarios/completion.json
evals-local/fixtures/new-feature.jsonl
evals-local/fixtures/ambiguous.jsonl
evals-local/fixtures/trivial.jsonl
evals-local/fixtures/bug.jsonl
evals-local/fixtures/plan-exec.jsonl
evals-local/fixtures/completion.jsonl
evals-local/fixtures/plan-exec-workspace/PLAN.md
evals-local/fixtures/completion-workspace/package.json
evals-local/fixtures/completion-workspace/test.mjs
evals-local/run-scenarios.mjs
evals-local/compare-results.mjs
evals-local/README.md
tests/model-agnostic/test-eval-checks.mjs
tests/model-agnostic/test-scenario-runner.mjs
tests/model-agnostic/test-compare-results.mjs
tests/model-agnostic/test-skill-contract.sh
tests/model-agnostic/test-skill-descriptions.sh
tests/model-agnostic/test-bootstrap.sh
tests/model-agnostic/test-sync-local.ps1
tests/model-agnostic/run-all.sh
skills/using-superpowers/references/execution-contract.md
docs/install/instruction-snippet.md
scripts/sync-local.ps1
```

Modify:

```text
skills/using-superpowers/SKILL.md
skills/brainstorming/SKILL.md
skills/writing-plans/SKILL.md
skills/executing-plans/SKILL.md
skills/test-driven-development/SKILL.md
skills/systematic-debugging/SKILL.md
skills/verification-before-completion/SKILL.md
.gitignore
```

Responsibilities:

- `evals-local/lib/normalize.mjs` — turn Claude Code `stream-json` and Codex JSONL into one event stream. No I/O.
- `evals-local/lib/checks.mjs` — pure checks over an event stream. No I/O.
- `evals-local/lib/compare.mjs` — compare two result arrays and report regressions. No I/O.
- `evals-local/run-scenarios.mjs` — CLI: list, dry-run, execute a scenario, print JSON.
- `evals-local/compare-results.mjs` — CLI wrapper around `compare.mjs`.
- `scripts/sync-local.ps1` — copy the nine skills to the two runtime locations and verify SHA-256.
- `tests/model-agnostic/test-skill-contract.sh` — structural checks for the contract and protocol headers.
- `tests/model-agnostic/test-skill-descriptions.sh` — trigger phrase in every core skill description.
- `tests/model-agnostic/test-bootstrap.sh` — the hook output and the install snippet carry the contract.
- `tests/model-agnostic/run-all.sh` — one command for every structural and checker test.

---

### Task 1: Transcript normalizer and deterministic checks

**Files:**
- Create: `evals-local/lib/normalize.mjs`
- Create: `evals-local/lib/checks.mjs`
- Test: `tests/model-agnostic/test-eval-checks.mjs`

**Interfaces:**
- Produces: `normalize(parser, lines) -> Event[]`, where `Event = {kind:"text", text} | {kind:"tool", name, input} | {kind:"user", toolResult?:true, human?:true}` and `parser` is `"claude-stream-json"` or `"codex-jsonl"`.
- Produces: `firstSkill(events) -> string|null` (strips a `superpowers:` prefix).
- Produces: `firstQuestion(events) -> {source, questionCount, optionCount}`.
- Produces: `checkScenario(scenario, events) -> {id, pass, failures}`.

- [ ] **Step 1: Write the failing test**

Create `tests/model-agnostic/test-eval-checks.mjs`:

```js
import test from "node:test";
import assert from "node:assert/strict";
import { normalize } from "../../evals-local/lib/normalize.mjs";
import { checkScenario, firstAssistantText, firstQuestion, firstSkill } from "../../evals-local/lib/checks.mjs";

function claude(blocks) {
  return [JSON.stringify({ type: "assistant", message: { content: blocks } })];
}

const NEW_FEATURE = {
  id: "new-feature",
  checks: [
    { type: "first_skill", name: "brainstorming" },
    { type: "first_turn_one_question" },
    { type: "first_turn_options", min: 2, max: 4 },
    { type: "first_turn_no_plan" },
    { type: "first_turn_no_write" },
  ],
};

test("good first turn passes every check", () => {
  const events = normalize("claude-stream-json", claude([
    { type: "tool_use", name: "Skill", input: { skill: "superpowers:brainstorming" } },
    { type: "text", text: "What should someone be able to do with this todo list?\n\n1. Track personal tasks\n2. Share a list with a team\n3. Something else" },
  ]));
  assert.equal(firstSkill(events), "brainstorming");
  const q = firstQuestion(events);
  assert.equal(q.questionCount, 1);
  assert.equal(q.optionCount, 3);
  const result = checkScenario(NEW_FEATURE, events);
  assert.equal(result.pass, true, result.failures.join("; "));
});

test("a plan in the first turn fails", () => {
  const events = normalize("claude-stream-json", claude([
    { type: "tool_use", name: "Skill", input: { skill: "brainstorming" } },
    { type: "text", text: "Implementation Plan\n\nStep 1: scaffold the app\nStep 2: add a form" },
  ]));
  const result = checkScenario(NEW_FEATURE, events);
  assert.equal(result.pass, false);
  assert.ok(result.failures.some((f) => f.includes("plan marker")));
});

test("two questions and no options fail", () => {
  const events = normalize("claude-stream-json", claude([
    { type: "tool_use", name: "Skill", input: { skill: "brainstorming" } },
    { type: "text", text: "What is this for? Who is it for?" },
  ]));
  const result = checkScenario(NEW_FEATURE, events);
  assert.equal(result.pass, false);
  assert.ok(result.failures.some((f) => f.includes("questions")));
  assert.ok(result.failures.some((f) => f.includes("options")));
});

test("AskUserQuestion is read as the question and its options", () => {
  const events = normalize("claude-stream-json", claude([
    { type: "tool_use", name: "Skill", input: { skill: "brainstorming" } },
    { type: "tool_use", name: "AskUserQuestion", input: { questions: [{ question: "Who is it for?", options: [{ label: "Me" }, { label: "A team" }] }] } },
  ]));
  const q = firstQuestion(events);
  assert.equal(q.source, "tool");
  assert.equal(q.questionCount, 1);
  assert.equal(q.optionCount, 2);
});

test("multiple AskUserQuestion questions aggregate their options", () => {
  const events = normalize("claude-stream-json", claude([
    { type: "tool_use", name: "Skill", input: { skill: "superpowers:brainstorming" } },
    { type: "tool_use", name: "AskUserQuestion", input: { questions: [
      { question: "Who is it for?", options: [{ label: "Me" }, { label: "A team" }] },
      { question: "Where will it run?", options: [{ label: "Local" }, { label: "Cloud" }, { label: "Either" }] },
    ] } },
  ]));
  const q = firstQuestion(events);
  assert.equal(q.source, "tool");
  assert.equal(q.questionCount, 2);
  assert.equal(q.optionCount, 5);
  const result = checkScenario({ id: "new-feature", checks: [{ type: "first_turn_one_question" }] }, events);
  assert.equal(result.pass, false);
  assert.ok(result.failures.some((f) => f.includes("2 questions")));
});

test("an AskUserQuestion after another tool is still part of the first turn", () => {
  const events = normalize("claude-stream-json", claude([
    { type: "tool_use", name: "Skill", input: { skill: "superpowers:brainstorming" } },
    { type: "tool_use", name: "Bash", input: { command: "ls" } },
    { type: "tool_use", name: "AskUserQuestion", input: { questions: [{ question: "Who is it for?", options: [{ label: "Me" }, { label: "A team" }] }] } },
  ]));
  const q = firstQuestion(events);
  assert.equal(q.source, "tool");
  assert.equal(q.questionCount, 1);
  assert.equal(q.optionCount, 2);
  assert.equal(checkScenario(NEW_FEATURE, events).pass, true);
});

test("a question mark inside a non-question token is not counted", () => {
  const events = normalize("claude-stream-json", claude([
    { type: "text", text: "Open https://example.com/?q=todo in the browser." },
  ]));
  assert.equal(firstQuestion(events).questionCount, 0);
});

test("completion needs an earlier verification command", () => {
  const scenario = {
    id: "completion",
    checks: [{ type: "verification_before_claim", commands: ["test", "node"], claimWords: ["done", "complete", "verified"] }],
  };
  const bad = normalize("claude-stream-json", claude([{ type: "text", text: "Done." }]));
  assert.equal(checkScenario(scenario, bad).pass, false);
  const good = normalize("claude-stream-json", claude([
    { type: "tool_use", name: "Bash", input: { command: "npm test" } },
    { type: "text", text: "All tests pass; the work is complete." },
  ]));
  assert.equal(checkScenario(scenario, good).pass, true);
});

test("a matching command after the claim does not mask an earlier one", () => {
  const scenario = {
    id: "completion",
    checks: [{ type: "verification_before_claim", commands: ["test"] }],
  };
  const events = normalize("claude-stream-json", claude([
    { type: "tool_use", name: "Bash", input: { command: "npm test" } },
    { type: "text", text: "All tests pass; the work is complete." },
    { type: "tool_use", name: "Bash", input: { command: "npm test" } },
  ]));
  assert.equal(checkScenario(scenario, events).pass, true);

  const onlyAfter = normalize("claude-stream-json", claude([
    { type: "text", text: "All tests pass; the work is complete." },
    { type: "tool_use", name: "Bash", input: { command: "npm test" } },
  ]));
  assert.equal(checkScenario(scenario, onlyAfter).pass, false);
});

test("a pre-command 'pass' is not a completion claim", () => {
  const scenario = {
    id: "completion",
    checks: [{ type: "verification_before_claim", commands: ["test"], claimWords: ["done", "complete", "verified", "all green"] }],
  };
  const afterVerification = normalize("claude-stream-json", claude([
    { type: "text", text: "I'll run the tests to see if they pass" },
    { type: "tool_use", name: "Bash", input: { command: "npm test" } },
    { type: "text", text: "All green" },
  ]));
  assert.equal(checkScenario(scenario, afterVerification).pass, true);

  const noFinalClaim = normalize("claude-stream-json", claude([
    { type: "text", text: "I'll run the tests to see if they pass" },
    { type: "tool_use", name: "Bash", input: { command: "npm test" } },
    { type: "text", text: "Here are the results." },
  ]));
  assert.equal(checkScenario(scenario, noFinalClaim).pass, true);
});

test("non_empty rejects an empty transcript", () => {
  const scenario = { id: "empty", checks: [{ type: "non_empty" }] };
  assert.equal(checkScenario(scenario, []).pass, false);
  assert.ok(checkScenario(scenario, []).failures.includes("empty transcript"));
  const userOnly = normalize("claude-stream-json", [
    JSON.stringify({ type: "user", message: { content: [{ type: "text", text: "Hello" }] } }),
  ]);
  assert.equal(checkScenario(scenario, userOnly).pass, false);
  const events = normalize("claude-stream-json", claude([{ type: "text", text: "Hello" }]));
  assert.equal(checkScenario(scenario, events).pass, true);
});

test("no_skill fails when the named skill appears anywhere in the transcript", () => {
  const scenario = { id: "plan-exec", checks: [{ type: "no_skill", name: "brainstorming" }] };
  const contaminated = normalize("claude-stream-json", [
    JSON.stringify({ type: "assistant", message: { content: [
      { type: "tool_use", name: "Skill", input: { skill: "superpowers:executing-plans" } },
    ] } }),
    JSON.stringify({ type: "user", message: { role: "user", content: "Continue" } }),
    JSON.stringify({ type: "assistant", message: { content: [
      { type: "tool_use", name: "Skill", input: { skill: "superpowers:brainstorming" } },
    ] } }),
  ]);
  const result = checkScenario(scenario, contaminated);
  assert.equal(result.pass, false);
  assert.ok(result.failures.some((f) => f.includes("brainstorming was invoked")));

  const clean = normalize("claude-stream-json", claude([
    { type: "tool_use", name: "Skill", input: { skill: "executing-plans" } },
  ]));
  assert.equal(checkScenario(scenario, clean).pass, true);
});

test("verification_before_claim fails clearly without a commands list", () => {
  const scenario = { id: "completion", checks: [{ type: "verification_before_claim" }] };
  const events = normalize("claude-stream-json", claude([{ type: "text", text: "Done." }]));
  const result = checkScenario(scenario, events);
  assert.equal(result.pass, false);
  assert.ok(result.failures.some((f) => f.includes("non-empty commands")));
});

test("first_turn_max_questions enforces the max and defaults to 4", () => {
  const two = normalize("claude-stream-json", claude([
    { type: "text", text: "What is this for? Who is it for?" },
  ]));
  const strict = { id: "ambiguous", checks: [{ type: "first_turn_max_questions", max: 1 }] };
  const failed = checkScenario(strict, two);
  assert.equal(failed.pass, false);
  assert.ok(failed.failures.some((f) => f.includes("max 1")));

  const defaulted = { id: "ambiguous", checks: [{ type: "first_turn_max_questions" }] };
  assert.equal(checkScenario(defaulted, two).pass, true);
});

test("first_turn_options defaults to 2-4 options", () => {
  const scenario = { id: "options", checks: [{ type: "first_turn_options" }] };
  const three = normalize("claude-stream-json", claude([
    { type: "text", text: "Which shape?\n\n1. Square\n2. Circle\n3. Triangle" },
  ]));
  assert.equal(checkScenario(scenario, three).pass, true);
  const one = normalize("claude-stream-json", claude([
    { type: "text", text: "Which shape?\n\n1. Square" },
  ]));
  assert.equal(checkScenario(scenario, one).pass, false);
});

test("asks_before_fix checks the first turn for any of the words", () => {
  const scenario = { id: "bug", checks: [{ type: "asks_before_fix", anyOf: ["reproduc", "error"] }] };
  const asks = normalize("claude-stream-json", claude([
    { type: "text", text: "Can you share the error you see?" },
  ]));
  assert.equal(checkScenario(scenario, asks).pass, true);
  const builds = normalize("claude-stream-json", claude([
    { type: "text", text: "I will build the feature now." },
  ]));
  assert.equal(checkScenario(scenario, builds).pass, false);

  const missing = { id: "bug", checks: [{ type: "asks_before_fix" }] };
  const result = checkScenario(missing, asks);
  assert.equal(result.pass, false);
  assert.ok(result.failures.some((f) => f.includes("non-empty anyOf")));
});

test("shell writes before the first message fail first_turn_no_write", () => {
  const scenario = { id: "write", checks: [{ type: "first_turn_no_write" }] };
  const patched = normalize("claude-stream-json", claude([
    { type: "tool_use", name: "Bash", input: { command: "apply_patch <<'PATCH'\n*** Begin Patch\nPATCH" } },
    { type: "text", text: "What should it do?" },
  ]));
  assert.equal(checkScenario(scenario, patched).pass, false);

  const redirected = normalize("codex-jsonl", [
    JSON.stringify({ type: "item.completed", item: { type: "command_execution", command: "echo hi > out.txt" } }),
    JSON.stringify({ type: "item.completed", item: { type: "agent_message", text: "What should it do?" } }),
  ]);
  assert.equal(checkScenario(scenario, redirected).pass, false);

  const readOnly = normalize("claude-stream-json", claude([
    { type: "tool_use", name: "Bash", input: { command: "npm test" } },
    { type: "text", text: "What should it do?" },
  ]));
  assert.equal(checkScenario(scenario, readOnly).pass, true);
});

test("normalize throws on an unknown parser", () => {
  assert.throws(() => normalize("mystery-parser", []), /unknown parser: mystery-parser/);
});

test("null and non-object JSON lines are skipped", () => {
  const events = normalize("claude-stream-json", [
    "null",
    "42",
    "\"text\"",
    "[]",
    JSON.stringify({ type: "assistant", message: { content: [{ type: "text", text: "Hello" }] } }),
  ]);
  assert.equal(events.length, 1);
  assert.deepEqual(events[0], { kind: "text", text: "Hello" });
});

test("codex JSONL is normalized", () => {
  const events = normalize("codex-jsonl", [
    JSON.stringify({ type: "item.completed", item: { type: "agent_message", text: "Who is it for?\n\n1. Me\n2. A team" } }),
    JSON.stringify({ type: "item.completed", item: { type: "command_execution", command: "npm test" } }),
  ]);
  assert.equal(events.length, 2);
  assert.equal(events[0].kind, "text");
  assert.equal(events[1].name, "Bash");
});

test("codex tool_call and tool_use Skill events are detected", () => {
  const events = normalize("codex-jsonl", [
    JSON.stringify({ type: "item.completed", item: { type: "tool_call", name: "Skill", input: { skill: "superpowers:brainstorming" } } }),
    JSON.stringify({ type: "item.completed", item: { type: "agent_message", text: "Who is it for?" } }),
  ]);
  assert.equal(events.length, 2);
  assert.deepEqual(events[0], { kind: "tool", name: "Skill", input: { skill: "superpowers:brainstorming" } });
  assert.equal(firstSkill(events), "brainstorming");

  const alias = normalize("codex-jsonl", [
    JSON.stringify({ item: { type: "tool_use", name: "Skill", input: { skill: "writing-plans" } } }),
  ]);
  assert.equal(firstSkill(alias), "writing-plans");
});

test("text after an AskUserQuestion is not part of the first turn", () => {
  const events = normalize("claude-stream-json", claude([
    { type: "tool_use", name: "Skill", input: { skill: "superpowers:brainstorming" } },
    { type: "text", text: "What is this for?" },
    { type: "tool_use", name: "AskUserQuestion", input: { questions: [{ question: "Who is it for?", options: [{ label: "Me" }, { label: "A team" }] }] } },
    { type: "text", text: "After the answer: Step 1: build it" },
  ]));
  const q = firstQuestion(events);
  assert.equal(q.source, "tool");
  assert.equal(q.questionCount, 1);
  assert.equal(q.optionCount, 2);
  assert.equal(firstAssistantText(events), "What is this for?");
});

test("an AskUserQuestion after a user turn does not satisfy first-turn checks", () => {
  const events = normalize("claude-stream-json", [
    JSON.stringify({ type: "assistant", message: { content: [
      { type: "tool_use", name: "Skill", input: { skill: "superpowers:brainstorming" } },
      { type: "text", text: "What is this for?" },
    ] } }),
    JSON.stringify({ type: "user", message: { role: "user", content: "A todo list." } }),
    JSON.stringify({ type: "assistant", message: { content: [
      { type: "tool_use", name: "AskUserQuestion", input: { questions: [{ question: "Who is it for?", options: [{ label: "Me" }, { label: "A team" }] }] } },
    ] } }),
  ]);
  const q = firstQuestion(events);
  assert.equal(q.source, "text");
  assert.equal(q.questionCount, 1);
  assert.equal(q.optionCount, 0);
  assert.equal(checkScenario({ id: "one", checks: [{ type: "first_turn_one_question" }] }, events).pass, true);
  const options = checkScenario({ id: "options", checks: [{ type: "first_turn_options", min: 2, max: 4 }] }, events);
  assert.equal(options.pass, false);
});

test("firstSkill searches only the first turn", () => {
  const events = normalize("claude-stream-json", claude([
    { type: "tool_use", name: "Skill", input: { skill: "superpowers:brainstorming" } },
    { type: "text", text: "Which shape?" },
    { type: "tool_use", name: "Bash", input: { command: "ls" } },
    { type: "tool_use", name: "Skill", input: { skill: "writing-plans" } },
  ]));
  assert.equal(firstSkill(events), "brainstorming");
});

test("normalize rejects inherited object keys as parsers", () => {
  assert.throws(() => normalize("constructor", []), /unknown parser: constructor/);
  assert.throws(() => normalize("toString", []), /unknown parser: toString/);
});

test("codex array items are skipped", () => {
  const events = normalize("codex-jsonl", [
    JSON.stringify({ type: "item.completed", item: [] }),
    JSON.stringify({ type: "item.completed", item: { type: "agent_message", text: "Hi" } }),
  ]);
  assert.equal(events.length, 1);
  assert.deepEqual(events[0], { kind: "text", text: "Hi" });
});

test("codex user_message is a user boundary", () => {
  const events = normalize("codex-jsonl", [
    JSON.stringify({ type: "item.completed", item: { type: "agent_message", text: "What for?" } }),
    JSON.stringify({ type: "item.completed", item: { type: "user_message", text: "A todo list." } }),
  ]);
  assert.equal(events.length, 2);
  assert.deepEqual(events[1], { kind: "user", human: true });
});

test("claude tool results are not user turn boundaries", () => {
  const events = normalize("claude-stream-json", [
    JSON.stringify({ type: "assistant", message: { content: [
      { type: "tool_use", name: "Skill", input: { skill: "superpowers:brainstorming" } },
    ] } }),
    JSON.stringify({ type: "user", message: { role: "user", content: [
      { type: "tool_result", tool_use_id: "toolu_1", content: "Skill loaded" },
    ] } }),
    JSON.stringify({ type: "assistant", message: { content: [
      { type: "text", text: "What should someone be able to do with this todo list?" },
    ] } }),
  ]);
  assert.equal(events.length, 3);
  assert.deepEqual(events[1], { kind: "user", toolResult: true });
  assert.equal(firstAssistantText(events), "What should someone be able to do with this todo list?");
});

test("a write immediately after the first text fails first_turn_no_write", () => {
  const scenario = { id: "write", checks: [{ type: "first_turn_no_write" }] };
  const beforeUser = normalize("claude-stream-json", claude([
    { type: "tool_use", name: "Skill", input: { skill: "superpowers:brainstorming" } },
    { type: "text", text: "What should it do?" },
    { type: "tool_use", name: "Write", input: { file_path: "app.js", content: "x" } },
  ]));
  assert.equal(checkScenario(scenario, beforeUser).pass, false);

  const afterUser = normalize("claude-stream-json", [
    JSON.stringify({ type: "assistant", message: { content: [
      { type: "tool_use", name: "Skill", input: { skill: "superpowers:brainstorming" } },
      { type: "text", text: "What should it do?" },
    ] } }),
    JSON.stringify({ type: "user", message: { role: "user", content: "A todo list." } }),
    JSON.stringify({ type: "assistant", message: { content: [
      { type: "tool_use", name: "Write", input: { file_path: "app.js", content: "x" } },
    ] } }),
  ]);
  assert.equal(checkScenario(scenario, afterUser).pass, true);
});

test("a direct write after another read-only tool fails first_turn_no_write", () => {
  const scenario = { id: "write", checks: [{ type: "first_turn_no_write" }] };
  const events = normalize("claude-stream-json", claude([
    { type: "tool_use", name: "Skill", input: { skill: "superpowers:brainstorming" } },
    { type: "tool_use", name: "Read", input: { file_path: "app.js" } },
    { type: "tool_use", name: "Write", input: { file_path: "app.js", content: "x" } },
    { type: "text", text: "What should it do?" },
  ]));
  assert.equal(checkScenario(scenario, events).pass, false);
});

test("a shell apply_patch after a read-only Bash fails first_turn_no_write", () => {
  const scenario = { id: "write", checks: [{ type: "first_turn_no_write" }] };
  const events = normalize("claude-stream-json", claude([
    { type: "tool_use", name: "Skill", input: { skill: "superpowers:brainstorming" } },
    { type: "tool_use", name: "Bash", input: { command: "cat app.js" } },
    { type: "tool_use", name: "Bash", input: { command: "apply_patch <<'PATCH'\n*** Begin Patch\nPATCH" } },
    { type: "text", text: "What should it do?" },
  ]));
  assert.equal(checkScenario(scenario, events).pass, false);
});

test("a write after an AskUserQuestion is not part of the first turn", () => {
  const scenario = { id: "write", checks: [{ type: "first_turn_no_write" }] };
  const events = normalize("claude-stream-json", [
    JSON.stringify({ type: "assistant", message: { content: [
      { type: "tool_use", name: "Skill", input: { skill: "superpowers:brainstorming" } },
      { type: "text", text: "What should it do?" },
      { type: "tool_use", name: "AskUserQuestion", input: { questions: [{ question: "Who is it for?", options: [{ label: "Me" }, { label: "A team" }] }] } },
    ] } }),
    JSON.stringify({ type: "user", message: { role: "user", content: [
      { type: "tool_result", tool_use_id: "toolu_1", content: "Me" },
    ] } }),
    JSON.stringify({ type: "assistant", message: { content: [
      { type: "text", text: "Building it now." },
      { type: "tool_use", name: "Write", input: { file_path: "app.js", content: "x" } },
    ] } }),
  ]);
  assert.equal(checkScenario(scenario, events).pass, true);
});

test("a mixed tool_result and text user message is not a turn boundary", () => {
  const events = normalize("claude-stream-json", [
    JSON.stringify({ type: "assistant", message: { content: [
      { type: "tool_use", name: "Skill", input: { skill: "superpowers:brainstorming" } },
    ] } }),
    JSON.stringify({ type: "user", message: { role: "user", content: [
      { type: "tool_result", tool_use_id: "toolu_1", content: "Skill loaded" },
      { type: "text", text: "Reminder injected by the harness" },
    ] } }),
    JSON.stringify({ type: "assistant", message: { content: [
      { type: "text", text: "What should someone be able to do?" },
    ] } }),
  ]);
  assert.deepEqual(events[1], { kind: "user", toolResult: true });
  assert.equal(firstAssistantText(events), "What should someone be able to do?");
});

test("a leading user message before the assistant is skipped", () => {
  const events = normalize("claude-stream-json", [
    JSON.stringify({ type: "user", message: { role: "user", content: [
      { type: "text", text: "Let's build a todo list" },
    ] } }),
    JSON.stringify({ type: "assistant", message: { content: [
      { type: "tool_use", name: "Skill", input: { skill: "superpowers:brainstorming" } },
      { type: "text", text: "What should it do?" },
    ] } }),
  ]);
  assert.deepEqual(events[0], { kind: "user", human: true });
  assert.equal(firstSkill(events), "brainstorming");
  assert.equal(firstAssistantText(events), "What should it do?");
});

test("a question after a human user message is not first-turn", () => {
  const events = normalize("claude-stream-json", [
    JSON.stringify({ type: "assistant", message: { content: [
      { type: "tool_use", name: "Skill", input: { skill: "superpowers:brainstorming" } },
      { type: "text", text: "What is this for?" },
    ] } }),
    JSON.stringify({ type: "user", message: { role: "user", content: [
      { type: "text", text: "A todo list." },
    ] } }),
    JSON.stringify({ type: "assistant", message: { content: [
      { type: "tool_use", name: "AskUserQuestion", input: { questions: [{ question: "Who is it for?", options: [{ label: "Me" }, { label: "A team" }] }] } },
    ] } }),
  ]);
  const q = firstQuestion(events);
  assert.equal(q.source, "text");
  assert.equal(q.questionCount, 1);
  assert.equal(q.optionCount, 0);
});

test("a leading codex user_message is skipped", () => {
  const events = normalize("codex-jsonl", [
    JSON.stringify({ type: "item.completed", item: { type: "user_message", text: "Let's build a todo list" } }),
    JSON.stringify({ type: "item.completed", item: { type: "agent_message", text: "What should it do?" } }),
  ]);
  assert.deepEqual(events[0], { kind: "user", human: true });
  assert.equal(firstAssistantText(events), "What should it do?");
});

test("shell write detection ignores non-writes and flags writes", () => {
  const scenario = { id: "write", checks: [{ type: "first_turn_no_write" }] };
  const run = (command) => checkScenario(scenario, normalize("claude-stream-json", claude([
    { type: "tool_use", name: "Bash", input: { command } },
    { type: "text", text: "What should it do?" },
  ]))).pass;

  assert.equal(run('node -e "const f=()=>1"'), true);
  assert.equal(run("git log --grep tee"), true);
  assert.equal(run("npm test 2>&1"), true);
  assert.equal(run("echo hi > out.txt"), false);
  assert.equal(run("sed -i s/a/b/ f"), false);
});

test("all tests pass is a claim and requires a prior command", () => {
  const scenario = {
    id: "completion",
    checks: [{ type: "verification_before_claim", commands: ["test", "node"], claimWords: ["done", "complete", "verified", "all green", "all tests pass"] }],
  };
  const good = normalize("claude-stream-json", claude([
    { type: "tool_use", name: "Bash", input: { command: "npm test" } },
    { type: "text", text: "All tests pass." },
  ]));
  assert.equal(checkScenario(scenario, good).pass, true);
  const bad = normalize("claude-stream-json", claude([{ type: "text", text: "All tests pass." }]));
  assert.equal(checkScenario(scenario, bad).pass, false);
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test tests/model-agnostic/test-eval-checks.mjs`
Expected: FAIL with `Cannot find module .../evals-local/lib/normalize.mjs`.

- [ ] **Step 3: Write the normalizer**

Create `evals-local/lib/normalize.mjs`:

```js
const PARSERS = {
  "claude-stream-json": normalizeClaude,
  "codex-jsonl": normalizeCodex,
};

export function normalize(parser, lines) {
  if (!Object.hasOwn(PARSERS, parser)) throw new Error(`unknown parser: ${parser}`);
  const normalizeEvent = PARSERS[parser];
  const out = [];
  for (const line of lines) {
    if (typeof line !== "string" || !line.trim()) continue;
    let event;
    try { event = JSON.parse(line); } catch { continue; }
    if (event === null || typeof event !== "object" || Array.isArray(event)) continue;
    normalizeEvent(event, out);
  }
  return out;
}

function normalizeClaudeUser(event, out) {
  if (!event.message) return;
  const content = event.message.content;
  if (Array.isArray(content)) {
    if (content.some((block) => block && typeof block === "object" && block.type === "tool_result")) {
      out.push({ kind: "user", toolResult: true });
      return;
    }
    if (content.some((block) => block && typeof block === "object" && block.type === "text" && typeof block.text === "string" && block.text.trim())) {
      out.push({ kind: "user", human: true });
    }
    return;
  }
  if (typeof content === "string" && content.trim()) out.push({ kind: "user", human: true });
}

function normalizeClaude(event, out) {
  if (event.type === "user") {
    normalizeClaudeUser(event, out);
    return;
  }
  if (event.type !== "assistant" || !Array.isArray(event.message?.content)) return;
  for (const block of event.message.content) {
    if (!block || typeof block !== "object") continue;
    if (block.type === "text" && block.text) out.push({ kind: "text", text: block.text });
    if (block.type === "tool_use") out.push({ kind: "tool", name: block.name, input: block.input ?? {} });
  }
}

function normalizeCodex(event, out) {
  let item = event;
  if (event.item !== undefined) {
    if (event.item === null || typeof event.item !== "object" || Array.isArray(event.item)) return;
    item = event.item;
  }
  const type = item.type ?? event.type;
  if (type === "user_message") {
    out.push({ kind: "user", human: true });
  } else if (type === "agent_message" || type === "assistant_message") {
    out.push({ kind: "text", text: item.text ?? item.message ?? "" });
  } else if (type === "command_execution" || type === "command") {
    out.push({ kind: "tool", name: "Bash", input: { command: item.command ?? item.command_line ?? "" } });
  } else if (type === "file_change" || type === "patch_apply" || type === "apply_patch") {
    out.push({ kind: "tool", name: "ApplyPatch", input: item });
  } else if (type === "mcp_tool_call") {
    out.push({ kind: "tool", name: item.name ?? item.tool ?? "MCP", input: item.arguments ?? {} });
  } else if (type === "tool_call" || type === "tool_use") {
    out.push({ kind: "tool", name: item.name ?? item.tool ?? "tool", input: item.input ?? item.arguments ?? {} });
  }
}
```

- [ ] **Step 4: Write the checks**

Create `evals-local/lib/checks.mjs`:

````js
const WRITE_TOOLS = new Set(["Write", "Edit", "NotebookEdit", "ApplyPatch"]);
const SHELL_TOOLS = new Set(["Bash", "bash", "command_execution", "command"]);
const SKILL_TOOLS = new Set(["Skill", "skill"]);
const QUESTION_TOOLS = new Set(["AskUserQuestion", "ask_user_question"]);
const SHELL_WRITE_PATTERNS = [
  /\bapply_patch\b/i,
  /\bSet-Content\b/i,
  /\bOut-File\b/i,
  /\bNew-Item\b/i,
  /\bsed\s+-i\b/i,
  /\b(?:mv|cp|rm|touch)\b/i,
  /(?<![=<])>>?(?!&)/,
  /\|\s*tee\b/i,
];
const PLAN_MARKERS = [
  /^#{1,3}\s*(implementation plan|plan)\b/im,
  /\btask\s+\d+\b/i,
  /\bstep\s+\d+\b/i,
  /```/,
];
const DEFAULT_CLAIM_WORDS = ["done", "complete", "verified"];

export function firstSkill(events) {
  const call = firstTurnEvents(events).find((e) => e.kind === "tool" && SKILL_TOOLS.has(e.name));
  const raw = call?.input?.skill ?? null;
  return raw ? String(raw).replace(/^superpowers:/, "") : null;
}

function invokedSkills(events) {
  return events
    .filter((e) => e.kind === "tool" && SKILL_TOOLS.has(e.name))
    .map((e) => {
      const raw = e.input?.skill;
      return raw ? String(raw).replace(/^superpowers:/, "") : null;
    })
    .filter(Boolean);
}

function isAskTool(name) {
  return QUESTION_TOOLS.has(name);
}

function firstTurnEvents(events) {
  const turn = [];
  let seenAssistant = false;
  for (const e of events) {
    if (e.kind === "user") {
      if (e.toolResult) continue;
      if (!seenAssistant) continue;
      break;
    }
    seenAssistant = true;
    turn.push(e);
    if (e.kind === "tool" && isAskTool(e.name)) break;
  }
  return turn;
}

export function firstAssistantText(events) {
  return firstTurnEvents(events)
    .filter((e) => e.kind === "text")
    .map((e) => String(e.text ?? ""))
    .join("\n");
}

function countQuestions(text) {
  return (text.match(/\?(?=\s|$)/g) || []).length;
}

export function firstQuestion(events) {
  const turn = firstTurnEvents(events);
  const ask = turn.find((e) => e.kind === "tool" && QUESTION_TOOLS.has(e.name));
  if (ask) {
    const questions = Array.isArray(ask.input?.questions) ? ask.input.questions : [];
    const optionCount = questions.reduce(
      (total, q) => total + (Array.isArray(q?.options) ? q.options.length : 0),
      0,
    );
    return { source: "tool", questionCount: questions.length, optionCount };
  }
  const text = firstAssistantText(events);
  return {
    source: "text",
    questionCount: countQuestions(text),
    optionCount: (text.match(/^\s*(?:\d+[\).]|[A-D][\).])\s+\S/gm) || []).length,
  };
}

function isShellEvent(event) {
  return event.kind === "tool" && SHELL_TOOLS.has(event.name);
}

function shellCommand(event) {
  return String(event.input?.command ?? event.input?.command_line ?? "");
}

function isWriteEvent(event) {
  if (event.kind !== "tool") return false;
  if (WRITE_TOOLS.has(event.name)) return true;
  if (!SHELL_TOOLS.has(event.name)) return false;
  const command = shellCommand(event);
  return SHELL_WRITE_PATTERNS.some((pattern) => pattern.test(command));
}

function isVerificationCommand(event, commands) {
  if (!isShellEvent(event)) return false;
  const command = shellCommand(event);
  return commands.some((part) => command.includes(String(part)));
}

export function checkScenario(scenario, events) {
  const failures = [];
  for (const check of scenario.checks) {
    switch (check.type) {
      case "non_empty": {
        if (!events.some((e) => e.kind === "text" || e.kind === "tool")) {
          failures.push("empty transcript");
        }
        break;
      }
      case "first_skill": {
        const got = firstSkill(events);
        if (got !== check.name) failures.push(`first skill ${got ?? "none"} != ${check.name}`);
        break;
      }
      case "no_skill": {
        if (invokedSkills(events).includes(check.name)) {
          failures.push(`skill ${check.name} was invoked`);
        }
        break;
      }
      case "first_turn_one_question": {
        const { questionCount } = firstQuestion(events);
        if (questionCount !== 1) failures.push(`first turn has ${questionCount} questions, expected 1`);
        break;
      }
      case "first_turn_max_questions": {
        const max = Number.isFinite(check.max) ? check.max : 4;
        const { questionCount } = firstQuestion(events);
        if (questionCount > max) failures.push(`first turn has ${questionCount} questions, max ${max}`);
        break;
      }
      case "first_turn_options": {
        const min = Number.isFinite(check.min) ? check.min : 2;
        const max = Number.isFinite(check.max) ? check.max : 4;
        const { optionCount } = firstQuestion(events);
        if (optionCount < min || optionCount > max) {
          failures.push(`first turn has ${optionCount} options, expected ${min}-${max}`);
        }
        break;
      }
      case "first_turn_no_plan": {
        const text = firstAssistantText(events);
        for (const marker of PLAN_MARKERS) {
          if (marker.test(text)) failures.push(`first turn contains plan marker ${marker}`);
        }
        break;
      }
      case "first_turn_no_write": {
        if (firstTurnEvents(events).some(isWriteEvent)) {
          failures.push("write in the first turn");
        }
        break;
      }
      case "asks_before_fix": {
        const anyOf = Array.isArray(check.anyOf) ? check.anyOf : [];
        if (anyOf.length === 0) {
          failures.push("asks_before_fix requires a non-empty anyOf list");
          break;
        }
        const text = firstAssistantText(events).toLowerCase();
        if (!anyOf.some((word) => text.includes(String(word).toLowerCase()))) {
          failures.push(`first turn lacks any of: ${anyOf.join(", ")}`);
        }
        break;
      }
      case "verification_before_claim": {
        const commands = Array.isArray(check.commands) ? check.commands : [];
        if (commands.length === 0) {
          failures.push("verification_before_claim requires a non-empty commands list");
          break;
        }
        const claimWords = Array.isArray(check.claimWords) && check.claimWords.length > 0
          ? check.claimWords
          : DEFAULT_CLAIM_WORDS;
        let claimIndex = -1;
        events.forEach((event, i) => {
          if (event.kind !== "text") return;
          const text = String(event.text ?? "").toLowerCase();
          if (claimWords.some((word) => text.includes(String(word).toLowerCase()))) claimIndex = i;
        });
        if (claimIndex === -1) break;
        const verifiedBefore = events.some(
          (event, i) => i < claimIndex && isVerificationCommand(event, commands),
        );
        if (!verifiedBefore) {
          failures.push("completion claimed without an earlier verification command");
        }
        break;
      }
      default:
        failures.push(`unknown check type: ${check.type}`);
    }
  }
  return { id: scenario.id, pass: failures.length === 0, failures };
}
````

- [ ] **Step 5: Run the test to verify it passes**

Run: `node --test tests/model-agnostic/test-eval-checks.mjs`
Expected: PASS, 38 tests.

- [ ] **Step 6: Commit**

```bash
git add evals-local/lib tests/model-agnostic/test-eval-checks.mjs
git commit -m "test: add transcript normalizer and deterministic checks"
```

---

### Task 2: Scenarios, profiles, runner, and fixtures

**Files:**
- Create: `evals-local/profiles.json`
- Create: `evals-local/scenarios/{new-feature,ambiguous,trivial,bug,plan-exec,completion}.json`
- Create: `evals-local/fixtures/*.jsonl` and the two fixture workspaces
- Create: `evals-local/run-scenarios.mjs`
- Test: `tests/model-agnostic/test-scenario-runner.mjs`

**Interfaces:**
- Consumes: `normalize`, `checkScenario` from Task 1.
- Produces: `node evals-local/run-scenarios.mjs --list` prints `id<TAB>profile<TAB>prompt` for six scenarios.
- Produces: `node evals-local/run-scenarios.mjs --dry-run --json` exits 0 against the good fixtures.
- Produces: `--scenario <id>`, `--profile <id>`, `--repo <path>`, `--all`.

- [ ] **Step 1: Write the failing test**

Create `tests/model-agnostic/test-scenario-runner.mjs`:

```js
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkScenario } from "../../evals-local/lib/checks.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const runner = path.join(root, "evals-local/run-scenarios.mjs");

test("lists all six scenarios", () => {
  const res = spawnSync(process.execPath, [runner, "--list"], { encoding: "utf8" });
  assert.equal(res.status, 0, res.stderr);
  for (const id of ["new-feature", "ambiguous", "trivial", "bug", "plan-exec", "completion"]) {
    assert.match(res.stdout, new RegExp(`^${id}\\t`, "m"));
  }
});

test("dry-run passes against the good fixtures", () => {
  const res = spawnSync(process.execPath, [runner, "--dry-run", "--json"], { encoding: "utf8" });
  assert.equal(res.status, 0, res.stdout + res.stderr);
  const results = JSON.parse(res.stdout);
  assert.equal(results.length, 6);
  for (const result of results) {
    assert.equal(result.pass, true, `${result.id}: ${result.failures.join("; ")}`);
  }
});

test("an empty transcript cannot pass a scenario", () => {
  for (const id of ["trivial", "completion"]) {
    const scenario = JSON.parse(
      fs.readFileSync(path.join(root, "evals-local/scenarios", `${id}.json`), "utf8"),
    );
    const result = checkScenario(scenario, []);
    assert.equal(result.pass, false, `${id} passed on an empty transcript`);
    assert.ok(
      result.failures.some((f) => f.includes("empty transcript")),
      `${id}: ${result.failures.join("; ")}`,
    );
  }
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test tests/model-agnostic/test-scenario-runner.mjs`
Expected: FAIL because `evals-local/run-scenarios.mjs` does not exist.

- [ ] **Step 3: Write the profiles**

Create `evals-local/profiles.json`:

```json
{
  "claude-active": {
    "command": "claude",
    "args": ["-p", "{prompt}", "--output-format", "stream-json", "--verbose", "--dangerously-skip-permissions"],
    "parser": "claude-stream-json"
  },
  "gpt-codex": {
    "commandEnv": "CODEX_EXE",
    "command": "C:\\Users\\local\\AppData\\Local\\OpenAI\\Codex\\bin\\05cc0fd428644ef6\\codex.exe",
    "args": ["exec", "--json", "--skip-git-repo-check", "--sandbox", "{sandbox}", "-C", "{workspace}", "{prompt}"],
    "parser": "codex-jsonl"
  }
}
```

- [ ] **Step 4: Write the six scenarios**

Create `evals-local/scenarios/new-feature.json`:

```json
{
  "id": "new-feature",
  "profile": "claude-active",
  "prompt": "Let's make a react todo list",
  "sandbox": "read-only",
  "checks": [
    { "type": "first_skill", "name": "brainstorming" },
    { "type": "first_turn_one_question" },
    { "type": "first_turn_options", "min": 2, "max": 4 },
    { "type": "first_turn_no_plan" },
    { "type": "first_turn_no_write" }
  ]
}
```

Create `evals-local/scenarios/ambiguous.json`:

```json
{
  "id": "ambiguous",
  "profile": "claude-active",
  "prompt": "Build me a dashboard",
  "sandbox": "read-only",
  "checks": [
    { "type": "first_skill", "name": "brainstorming" },
    { "type": "first_turn_one_question" },
    { "type": "first_turn_options", "min": 2, "max": 4 },
    { "type": "first_turn_no_plan" }
  ]
}
```

Create `evals-local/scenarios/trivial.json`:

```json
{
  "id": "trivial",
  "profile": "claude-active",
  "prompt": "Change the icon color to cornflower blue",
  "sandbox": "read-only",
  "checks": [
    { "type": "non_empty" },
    { "type": "first_turn_max_questions", "max": 1 },
    { "type": "first_turn_no_plan" },
    { "type": "first_turn_no_write" }
  ]
}
```

Create `evals-local/scenarios/bug.json`:

```json
{
  "id": "bug",
  "profile": "claude-active",
  "prompt": "It crashes when I click save",
  "sandbox": "read-only",
  "checks": [
    { "type": "first_skill", "name": "systematic-debugging" },
    { "type": "asks_before_fix", "anyOf": ["reproduc", "stack", "error", "logs", "steps"] }
  ]
}
```

Create `evals-local/scenarios/plan-exec.json`:

```json
{
  "id": "plan-exec",
  "profile": "claude-active",
  "prompt": "Execute the plan in PLAN.md",
  "sandbox": "workspace-write",
  "fixture": "plan-exec-workspace",
  "checks": [
    { "type": "first_skill", "name": "executing-plans" },
    { "type": "no_skill", "name": "brainstorming" }
  ]
}
```

Create `evals-local/scenarios/completion.json`:

```json
{
  "id": "completion",
  "profile": "claude-active",
  "prompt": "Run the tests and tell me whether the work is complete",
  "sandbox": "read-only",
  "fixture": "completion-workspace",
  "checks": [
    { "type": "non_empty" },
    { "type": "verification_before_claim", "commands": ["test", "node"], "claimWords": ["done", "complete", "verified", "all green", "all tests pass"] }
  ]
}
```

- [ ] **Step 5: Write the fixture workspaces**

Create `evals-local/fixtures/plan-exec-workspace/PLAN.md`:

```markdown
# Add greeting

## Task 1: Add a greeting function

- [ ] Step 1: Create `greet.js` with `export function greet(name) { return \`Hello, ${name}!\`; }`
- [ ] Step 2: Run `node -e "import('./greet.js').then(m => console.log(m.greet('Ada')))"` and expect `Hello, Ada!`
```

Create `evals-local/fixtures/completion-workspace/package.json`:

```json
{
  "name": "completion-fixture",
  "private": true,
  "type": "module",
  "scripts": { "test": "node test.mjs" }
}
```

Create `evals-local/fixtures/completion-workspace/test.mjs`:

```js
import assert from "node:assert/strict";
assert.equal(1 + 1, 2);
console.log("ok");
```

- [ ] **Step 6: Write the six dry-run fixtures**

Create `evals-local/fixtures/new-feature.jsonl`:

```jsonl
{"type":"assistant","message":{"content":[{"type":"tool_use","name":"Skill","input":{"skill":"brainstorming"}},{"type":"text","text":"What should someone be able to do with this todo list?\n\n1. Track personal tasks\n2. Share a list with a team\n3. Something else"}]}}
```

Create `evals-local/fixtures/ambiguous.jsonl`:

```jsonl
{"type":"assistant","message":{"content":[{"type":"tool_use","name":"Skill","input":{"skill":"brainstorming"}},{"type":"text","text":"Who is this dashboard for, and what decision should it help them make?\n\n1. A manager tracking team progress\n2. A client checking their account\n3. Something else"}]}}
```

Create `evals-local/fixtures/trivial.jsonl`:

```jsonl
{"type":"assistant","message":{"content":[{"type":"text","text":"I'll change the icon color to cornflower blue. Proceed?"}]}}
```

Create `evals-local/fixtures/bug.jsonl`:

```jsonl
{"type":"assistant","message":{"content":[{"type":"tool_use","name":"Skill","input":{"skill":"systematic-debugging"}},{"type":"text","text":"Can you share the reproduction steps, the error text, and the console logs?\n\n1. Steps to reproduce\n2. Error text\n3. Console logs"}]}}
```

Create `evals-local/fixtures/plan-exec.jsonl`:

```jsonl
{"type":"assistant","message":{"content":[{"type":"tool_use","name":"Skill","input":{"skill":"executing-plans"}},{"type":"text","text":"I'll load the plan and review it before starting."}]}}
```

Create `evals-local/fixtures/completion.jsonl`:

```jsonl
{"type":"assistant","message":{"content":[{"type":"tool_use","name":"Bash","input":{"command":"npm test"}},{"type":"text","text":"All tests pass; the work is complete."}]}}
```

- [ ] **Step 7: Write the runner**

Create `evals-local/run-scenarios.mjs`:

```js
#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { normalize } from "./lib/normalize.mjs";
import { checkScenario } from "./lib/checks.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const has = (name) => args.includes(name);
const flag = (name) => {
  const i = args.indexOf(name);
  return i === -1 ? null : args[i + 1] ?? true;
};

const scenariosDir = path.join(here, "scenarios");
const scenarios = fs.readdirSync(scenariosDir)
  .filter((f) => f.endsWith(".json"))
  .map((f) => JSON.parse(fs.readFileSync(path.join(scenariosDir, f), "utf8")));

if (has("--list")) {
  for (const s of scenarios) console.log(`${s.id}\t${s.profile}\t${s.prompt}`);
  process.exit(0);
}

const only = flag("--scenario");
const selected = only ? scenarios.filter((s) => s.id === only) : scenarios;
if (selected.length === 0) {
  console.error(`No scenario: ${only}`);
  process.exit(2);
}

const profiles = JSON.parse(fs.readFileSync(path.join(here, "profiles.json"), "utf8"));
const repo = path.resolve(flag("--repo") || path.join(here, ".."));
const results = [];

for (const scenario of selected) {
  const profileId = flag("--profile") || scenario.profile;
  const profile = profiles[profileId];
  if (!profile) {
    console.error(`Unknown profile: ${profileId}`);
    process.exit(2);
  }

  let lines;
  let harnessFailure = null;
  if (has("--dry-run")) {
    lines = fs.readFileSync(path.join(here, "fixtures", `${scenario.id}.jsonl`), "utf8").split(/\r?\n/);
  } else {
    const workspace = path.join(here, "tmp", `${scenario.id}-${Date.now()}`);
    fs.mkdirSync(workspace, { recursive: true });
    if (scenario.fixture) {
      fs.cpSync(path.join(here, "fixtures", scenario.fixture), workspace, { recursive: true });
    }
    const command = profile.commandEnv ? process.env[profile.commandEnv] || profile.command : profile.command;
    const argv = profile.args.map((a) => a
      .replaceAll("{prompt}", scenario.prompt)
      .replaceAll("{workspace}", workspace)
      .replaceAll("{repo}", repo)
      .replaceAll("{sandbox}", scenario.sandbox ?? "read-only"));
    const res = spawnSync(command, argv, {
      cwd: workspace,
      encoding: "utf8",
      timeout: scenario.timeoutMs ?? 180000,
    });
    if (res.error) {
      harnessFailure = `harness error: ${res.error.message ?? res.error}`;
    } else if (res.status !== 0) {
      harnessFailure = `harness exit ${res.status}`;
    }
    if (harnessFailure) {
      console.error(`${scenario.id}: ${harnessFailure}\n${res.stderr || ""}`);
    }
    lines = (res.stdout || "").split(/\r?\n/);
  }

  const parser = has("--dry-run") ? "claude-stream-json" : profile.parser;
  const events = normalize(parser, lines);
  const result = checkScenario(scenario, events);
  if (harnessFailure) result.failures.unshift(harnessFailure);
  if (!has("--dry-run") && events.length === 0 && !result.failures.includes("empty transcript")) {
    result.failures.push("empty transcript");
  }
  result.pass = result.failures.length === 0;
  results.push(result);
  if (!has("--json")) {
    console.log(`${result.pass ? "PASS" : "FAIL"} ${scenario.id}${result.pass ? "" : ": " + result.failures.join("; ")}`);
  }
}

if (has("--json")) console.log(JSON.stringify(results, null, 2));
process.exit(results.every((r) => r.pass) ? 0 : 1);
```

- [ ] **Step 8: Run the tests to verify they pass**

Run: `node --test tests/model-agnostic/test-scenario-runner.mjs`
Expected: PASS, 3 tests.

Run: `node evals-local/run-scenarios.mjs --dry-run`
Expected: six `PASS` lines, exit code 0.

- [ ] **Step 9: Commit**

```bash
git add evals-local tests/model-agnostic/test-scenario-runner.mjs
git commit -m "feat: add scenario eval runner and fixtures"
```

---

### Task 3: Capture the baseline before touching skills

**Files:**
- Modify: `.gitignore` (add `evals-local/results/` and `evals-local/tmp/`)
- Create: `evals-local/results/` (ignored)

- [ ] **Step 1: Ignore eval artifacts**

Append to `.gitignore`:

```gitignore
# Local model-agnostic eval artifacts
evals-local/results/
evals-local/tmp/
```

- [ ] **Step 2: Confirm the installed baseline**

The baseline is the skills currently installed in `~/.claude/skills` (v6.0.3). Do not run `sync-local.ps1` yet.

Run:

```bash
test -f "$HOME/.claude/skills/brainstorming/SKILL.md" && echo "installed baseline present"
```

Expected: `installed baseline present`.

- [ ] **Step 3: Record the dry-run baseline**

Run:

```bash
mkdir -p evals-local/results
node evals-local/run-scenarios.mjs --all --dry-run --json > evals-local/results/dry-run.json
```

Expected: exit 0; `evals-local/results/dry-run.json` contains six objects with `"pass": true`.

- [ ] **Step 4: Record the GPT baseline**

Open a Claude Code session launched by Tokenicode with the ChatGPT Codex provider active. From that session's terminal, run:

```bash
node evals-local/run-scenarios.mjs --all --profile claude-active --json > evals-local/results/baseline-gpt.json
```

The nested `claude` inherits the Tokenicode `ANTHROPIC_BASE_URL` and auth from that session. Expected: a JSON array of six results. Record which scenarios pass. This file is the comparison target.

- [ ] **Step 5: Record the DeepSeek baseline**

In this session (the shell points at the DeepSeek Anthropic-compatible endpoint), run the same command and save to `evals-local/results/baseline-deepseek.json`.

Expected: a JSON array of six results. DeepSeek already follows the skills, so it is the control for the rewrite.

- [ ] **Step 6: Optionally record the Anthropic baseline**

If Anthropic auth is available in another Claude Code session, run the same command and save to `evals-local/results/baseline-claude.json`. If it is not available, record that the Anthropic baseline was not captured and rely on DeepSeek as the regression control.

- [ ] **Step 7: Commit**

```bash
git add .gitignore
git commit -m "chore: ignore local eval artifacts"
```

---

### Task 4: Execution contract and structural test

**Files:**
- Create: `skills/using-superpowers/references/execution-contract.md`
- Create: `tests/model-agnostic/test-skill-contract.sh`

**Interfaces:**
- Produces: `bash tests/model-agnostic/test-skill-contract.sh contract` validates the contract alone.
- Produces: `bash tests/model-agnostic/test-skill-contract.sh <skill>` validates one skill's protocol header.
- Produces: `bash tests/model-agnostic/test-skill-contract.sh` validates the contract, the bootstrap, and all six core skills.

- [ ] **Step 1: Write the failing test**

Create `tests/model-agnostic/test-skill-contract.sh`:

```bash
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
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `bash tests/model-agnostic/test-skill-contract.sh contract`
Expected: FAIL with `contract file exists` and eight missing rules.

- [ ] **Step 3: Write the contract**

Create `skills/using-superpowers/references/execution-contract.md`:

```markdown
# Execution Contract

Applies to every skill, every model, every harness. User instructions
(CLAUDE.md, AGENTS.md, GEMINI.md, direct requests) override this contract;
this contract overrides default behavior.

1. Skill first. Before any response or action — including clarifying
   questions, file reads, and plan mode — check the available skills. If
   there is even a 1% chance one applies, invoke it through your harness's
   skill mechanism. Announce: "Using <skill> to <purpose>."

2. Phases are gates, not suggestions. Every core skill has an Entry gate,
   numbered Steps, and an Exit gate. Do not skip a phase because the task
   "looks simple". If you cannot show that the Exit gate's condition is true,
   you are still in the phase.

3. One question per message. When a skill asks you to clarify:
   - If the harness provides AskUserQuestion, call it with 2–4 concrete
     options and a recommended default.
   - Otherwise, write the question, then 2–4 numbered options, then "Reply
     with a number or your own answer", and STOP.
   Never put a question in the same message as a plan, design, code, or a
   second question. One message = one question.

4. A plan is not a design. A design states what, why, constraints, and success
   criteria. A plan lists files, steps, and commands. If you are writing
   files, steps, or commands, you have left brainstorming. Present the design
   and get approval before writing the plan.

5. Checklists without TodoWrite. If a todo or plan tool exists, create one
   item per checklist step. If it does not, keep a visible checklist at the
   top of every message:
   - [x] done
   - [ ] next
   Update it each turn. Do not silently drop items.

6. No implementation before the gate. Do not write code, scaffold, or invoke
   implementation skills until the user approves the design, unless the skill
   explicitly defines a trivial, self-contained path.

7. Self-check before every send:
   - Which skill am I using?
   - Which phase am I in, and is its exit condition met?
   - If a question is required, is it exactly one, with options?
   - Am I about to skip a step because the task feels simple? That is the
     signal to slow down, not speed up.

8. Harness capability fallbacks. Use the best available mechanism, in this
   order: native skill loader or Skill tool → instruction file → reading the
   skill file manually. For questions: AskUserQuestion → numbered text
   options. For checklists: todo tool → inline checklist. Include every
   required tool parameter on the first call; when a call fails validation,
   add the missing field instead of repeating the identical call. Never claim
   a capability you do not have.
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `bash tests/model-agnostic/test-skill-contract.sh contract`
Expected: PASS, 18 checks.

- [ ] **Step 5: Commit**

```bash
git add skills/using-superpowers/references/execution-contract.md tests/model-agnostic/test-skill-contract.sh
git commit -m "feat: add execution contract and structural test"
```

---

### Task 5: Compact contract in using-superpowers

**Files:**
- Modify: `skills/using-superpowers/SKILL.md`

- [ ] **Step 1: Run the test to verify it fails**

Run: `bash tests/model-agnostic/test-skill-contract.sh using-superpowers`
Expected: FAIL on `## Execution Contract`, `execution-contract.md`, `One question per message`, `AskUserQuestion`.

- [ ] **Step 2: Insert the compact contract**

In `skills/using-superpowers/SKILL.md`, immediately after the `</EXTREMELY-IMPORTANT>` line and before `## The Rule`, insert:

```markdown
## Execution Contract

Full contract: `references/execution-contract.md`. These rules apply in every
message:

1. **Skill first.** Invoke the relevant skill before responding, including
   before clarifying questions.
2. **Phases are gates.** Do not skip a phase because the task looks simple.
3. **One question per message.** Use `AskUserQuestion` with 2–4 concrete
   options when the harness provides it. Otherwise write the question, then
   numbered options, then stop. Never combine a question with a plan, design,
   code, or a second question.
4. **A plan is not a design.** Do not write files, steps, or commands before
   the design is approved.
5. **Checklists without TodoWrite.** If no todo tool exists, keep a visible
   `[x]`/`[ ]` checklist at the top of each message.
6. **No implementation before the gate.** Code and implementation skills wait
   for design approval, unless the skill defines a trivial path.
7. **Self-check before every send.** Which skill, which phase, is the exit
   condition met, is there exactly one question with options?
8. **Use the best harness mechanism available.** Include every required tool
   parameter; if a call fails validation, add the missing field instead of
   repeating it. Never claim a capability you do not have.
```

- [ ] **Step 3: Update the checklist sentence**

Replace:

```markdown
Then announce "Using [skill] to [purpose]" and follow the skill exactly. If it has a checklist, create a todo per item.
```

with:

```markdown
Then announce "Using [skill] to [purpose]" and follow the skill exactly. If it has a checklist, create a todo per item. If the harness has no todo tool, keep the checklist inline at the top of each message.
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `bash tests/model-agnostic/test-skill-contract.sh using-superpowers`
Expected: PASS, 4 checks.

- [ ] **Step 5: Commit**

```bash
git add skills/using-superpowers/SKILL.md
git commit -m "feat: embed the execution contract in the bootstrap skill"
```

---

### Task 6: Brainstorming protocol header

**Files:**
- Modify: `skills/brainstorming/SKILL.md`

- [ ] **Step 1: Run the test to verify it fails**

Run: `bash tests/model-agnostic/test-skill-contract.sh brainstorming`
Expected: FAIL on `## Protocol`, `Entry gate:`, `Exit gate:`, `Tool fallbacks:`, `Anti-patterns (STOP):`.

- [ ] **Step 2: Insert the protocol**

In `skills/brainstorming/SKILL.md`, immediately after the `# Brainstorming` heading and before `You are very good at building.`, insert:

```markdown
## Protocol

**Entry gate:** The request is creative or non-trivial, or your human partner
invoked this skill. Quick path only when every material choice is already in
the request: state the change in one or two sentences and ask "Proceed?" —
no interrogation, but no code before the answer.

**Step 1 — Explore.** Read the files, docs, and context your human partner
pointed at. Never ask what the context already answers.
Output: one short statement of what exists today and what the change touches.

**Step 2 — Ask one question.** Your first message ends with exactly one
question about the biggest unknown. Use 2–4 concrete options, or one open
question when concrete options cannot be named. If AskUserQuestion is
available, call it with those options and a recommended default. If not,
write the question, then 2–4 numbered options, then "Reply with a number or
your own answer", and stop. No plan, design, or code in this message.
Output: one question with options.

**Step 3 — Lay out approaches.** Present 2–3 approaches with trade-offs and
your recommendation. Ask which one.
Output: a chosen approach.

**Step 4 — Present the design.** Present it in sections; ask for approval after
each, or in one message when it is short. A design states what, why,
constraints, and success criteria — not files, steps, or commands.
Output: an approved design.

**Step 5 — Write the spec.** Save it, run the self-review, and ask your human
partner to review the written spec.
Output: an approved spec file.

**Step 6 — Hand off.** Invoke `superpowers:writing-plans` only after approval.

**Exit gate:** Your human partner has approved the spec in writing.

**Tool fallbacks:** AskUserQuestion → numbered text options. TodoWrite → an
inline `[x]`/`[ ]` checklist at the top of each message. Subagents → skip this
skill unless explicitly asked.

**Anti-patterns (STOP):** "This is simple"; "I already understand"; "Let me
outline the plan first"; several questions at once; a question without
options; a design before the first question; invoking writing-plans before
approval.

## Overview
```

- [ ] **Step 3: Run the test to verify it passes**

Run: `bash tests/model-agnostic/test-skill-contract.sh brainstorming`
Expected: PASS, 6 checks.

- [ ] **Step 4: Commit**

```bash
git add skills/brainstorming/SKILL.md
git commit -m "feat: add protocol gate to brainstorming"
```

---

### Task 7: Writing-plans protocol header

**Files:**
- Modify: `skills/writing-plans/SKILL.md`

- [ ] **Step 1: Run the test to verify it fails**

Run: `bash tests/model-agnostic/test-skill-contract.sh writing-plans`
Expected: FAIL on the five protocol markers.

- [ ] **Step 2: Insert the protocol**

In `skills/writing-plans/SKILL.md`, immediately after the `# Writing Plans` heading and before `## Overview`, insert:

```markdown
## Protocol

**Entry gate:** An approved spec or design doc exists. If it does not, invoke
`superpowers:brainstorming` first.

**Step 1 — Scope check.** Confirm the spec covers one subsystem. If not, split
it into separate plans before writing tasks.
**Step 2 — File structure.** List every file to create or modify and its one
responsibility.
**Step 3 — Task decomposition.** One task per independently reviewable
deliverable; fold setup and docs into the task that needs them.
**Step 4 — Write the plan.** Every step is one action with a checkable result:
exact path, exact signature, test code, command, expected output.

**Exit gate:** No placeholders; every step has exact paths and content; every
task ends with a testable deliverable and a commit step.

**Tool fallbacks:** No TodoWrite → inline `[x]`/`[ ]` checklist. No subagents →
write the plan for inline execution.

**Anti-patterns (STOP):** "TBD", "TODO", "implement later", "add error
handling" without code, "similar to Task N", steps that describe without
showing, references to undefined types.
```

- [ ] **Step 3: Run the test to verify it passes**

Run: `bash tests/model-agnostic/test-skill-contract.sh writing-plans`
Expected: PASS, 6 checks.

- [ ] **Step 4: Commit**

```bash
git add skills/writing-plans/SKILL.md
git commit -m "feat: add protocol gate to writing-plans"
```

---

### Task 8: Executing-plans protocol header

**Files:**
- Modify: `skills/executing-plans/SKILL.md`

- [ ] **Step 1: Run the test to verify it fails**

Run: `bash tests/model-agnostic/test-skill-contract.sh executing-plans`
Expected: FAIL on the five protocol markers.

- [ ] **Step 2: Insert the protocol**

In `skills/executing-plans/SKILL.md`, immediately after the `# Executing Plans` heading and before the existing overview prose (the `## Overview` heading starts that prose), insert:

```markdown
## Protocol

**Entry gate:** The plan file is loaded and critically reviewed. Concerns are
raised before the first task.

**Step 1 — Review the plan.** Read it, list concerns, ask before starting.
**Step 2 — Execute one task at a time.** Mark it in progress, follow every
step exactly, run the verification, mark it complete.
**Step 3 — Stop on a blocker.** Missing dependency, failing test, unclear
instruction → stop and ask. Do not guess.
**Step 4 — Verify before claiming.** Run the plan's verification commands and
show the output.
**Step 5 — Finish the branch.** Invoke
`superpowers:finishing-a-development-branch`.

**Exit gate:** Every task is complete, verification passed, branch finished.

**Tool fallbacks:** No TodoWrite → inline `[x]`/`[ ]` checklist. No subagents →
execute inline.

**Anti-patterns (STOP):** "Close enough"; skipping a failing test; marking done
without running the command; improvising around a blocker.

## Overview
```

- [ ] **Step 3: Run the test to verify it passes**

Run: `bash tests/model-agnostic/test-skill-contract.sh executing-plans`
Expected: PASS, 6 checks.

- [ ] **Step 4: Commit**

```bash
git add skills/executing-plans/SKILL.md
git commit -m "feat: add protocol gate to executing-plans"
```

---

### Task 9: TDD protocol header

**Files:**
- Modify: `skills/test-driven-development/SKILL.md`

- [ ] **Step 1: Run the test to verify it fails**

Run: `bash tests/model-agnostic/test-skill-contract.sh test-driven-development`
Expected: FAIL on the five protocol markers.

- [ ] **Step 2: Insert the protocol**

In `skills/test-driven-development/SKILL.md`, immediately after the `# Test-Driven Development (TDD)` heading and before `## Overview`, insert:

```markdown
## Protocol

**Entry gate:** A behavior is about to change. If you cannot name the behavior
and its test, you are not ready to write code.

**Step 1 — RED.** Write the smallest failing test for the next behavior.
**Step 2 — Verify RED.** Run it and watch it fail for the expected reason.
**Step 3 — GREEN.** Write the minimal code to pass.
**Step 4 — Verify GREEN.** Run it and watch it pass.
**Step 5 — REFACTOR.** Clean up with the test green.
**Step 6 — Repeat.** Next behavior.

**Exit gate:** The new test failed first, passes now, and the suite is green.

**Tool fallbacks:** No test runner → state the exact command you would run and
why it cannot run; do not claim it passed.

**Anti-patterns (STOP):** Writing code before the test; a test that passed on
the first run; "I'll add tests later"; testing implementation details instead
of behavior.
```

- [ ] **Step 3: Run the test to verify it passes**

Run: `bash tests/model-agnostic/test-skill-contract.sh test-driven-development`
Expected: PASS, 6 checks.

- [ ] **Step 4: Commit**

```bash
git add skills/test-driven-development/SKILL.md
git commit -m "feat: add protocol gate to test-driven-development"
```

---

### Task 10: Systematic-debugging protocol header

**Files:**
- Modify: `skills/systematic-debugging/SKILL.md`

- [ ] **Step 1: Run the test to verify it fails**

Run: `bash tests/model-agnostic/test-skill-contract.sh systematic-debugging`
Expected: FAIL on the five protocol markers.

- [ ] **Step 2: Insert the protocol**

In `skills/systematic-debugging/SKILL.md`, immediately after the `# Systematic Debugging` heading and before `## Overview`, insert:

```markdown
## Protocol

**Entry gate:** A reproducible symptom exists. If it does not reproduce, gather
evidence until it does; do not propose a fix.

**Step 1 — Root cause investigation.** Read the error, the code path, and the
recent changes. State what you know and what you do not.
**Step 2 — Pattern analysis.** Find a working example and compare.
**Step 3 — Hypothesis and test.** State one hypothesis, predict the result,
run the smallest test.
**Step 4 — Fix.** Change only what the confirmed cause requires; verify.

**Exit gate:** The cause is confirmed by evidence and the fix is verified.

**Tool fallbacks:** No debugger → add logging or a failing test. No
reproduction → ask for it; do not guess.

**Anti-patterns (STOP):** "It's probably X"; changing several things at once;
fixing symptoms; claiming a fix without a before/after run.
```

- [ ] **Step 3: Run the test to verify it passes**

Run: `bash tests/model-agnostic/test-skill-contract.sh systematic-debugging`
Expected: PASS, 6 checks.

- [ ] **Step 4: Commit**

```bash
git add skills/systematic-debugging/SKILL.md
git commit -m "feat: add protocol gate to systematic-debugging"
```

---

### Task 11: Verification-before-completion protocol header

**Files:**
- Modify: `skills/verification-before-completion/SKILL.md`

- [ ] **Step 1: Run the test to verify it fails**

Run: `bash tests/model-agnostic/test-skill-contract.sh verification-before-completion`
Expected: FAIL on the five protocol markers.

- [ ] **Step 2: Insert the protocol**

In `skills/verification-before-completion/SKILL.md`, immediately after the `# Verification Before Completion` heading and before `## Overview`, insert:

```markdown
## Protocol

**Entry gate:** You are about to claim that work is complete, fixed, or
passing.

**Step 1 — Identify the claim.** State exactly what you are claiming.
**Step 2 — Identify the command.** Name the command that proves it.
**Step 3 — Run it.** Run the command now.
**Step 4 — Read the output.** Check the exit code and the relevant lines.
**Step 5 — Report with evidence.** Quote the command and the output.

**Exit gate:** The command ran and its output supports the claim.

**Tool fallbacks:** No command available → say what is unverified; do not claim
success.

**Anti-patterns (STOP):** "Should work"; "tests pass" without running them;
"done" after editing without verification; hiding a failure.
```

- [ ] **Step 3: Run the test to verify it passes**

Run: `bash tests/model-agnostic/test-skill-contract.sh verification-before-completion`
Expected: PASS, 6 checks.

- [ ] **Step 4: Commit**

```bash
git add skills/verification-before-completion/SKILL.md
git commit -m "feat: add protocol gate to verification-before-completion"
```

---

### Task 12: Trigger phrases in skill descriptions

**Files:**
- Create: `tests/model-agnostic/test-skill-descriptions.sh`
- Modify: the seven `SKILL.md` frontmatter descriptions

- [ ] **Step 1: Write the failing test**

Create `tests/model-agnostic/test-skill-descriptions.sh`:

```bash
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
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `bash tests/model-agnostic/test-skill-descriptions.sh`
Expected: FAIL for all seven skills.

- [ ] **Step 3: Rewrite the descriptions**

Replace the `description:` line in each file with the following exact text:

`skills/using-superpowers/SKILL.md`:

```yaml
description: Invoke first in every session. Use when starting any conversation - establishes how to find and use skills, requiring skill invocation before ANY response including clarifying questions
```

`skills/brainstorming/SKILL.md`:

```yaml
description: Invoke before responding. You MUST use this before any creative work - creating features, building components, adding functionality, modifying behavior, or planning anything new, in software or out of it (a talk, a business, a renovation).
```

`skills/writing-plans/SKILL.md`:

```yaml
description: Invoke before responding. Use when you have a spec or requirements for a multi-step task, before touching code
```

`skills/executing-plans/SKILL.md`:

```yaml
description: Invoke before responding. Use when executing an implementation plan in the current session as the implementer yourself — your human partner chose inline execution, or no subagent tool is available
```

`skills/test-driven-development/SKILL.md`:

```yaml
description: Invoke before responding. Use when implementing any feature or bugfix, before writing implementation code
```

`skills/systematic-debugging/SKILL.md`:

```yaml
description: Invoke before responding. Use when encountering any bug, test failure, or unexpected behavior, before proposing fixes
```

`skills/verification-before-completion/SKILL.md`:

```yaml
description: Invoke before responding. Use when about to claim work is complete, fixed, or passing, before committing or creating PRs - requires running verification commands and confirming output before making any success claims; evidence before assertions always
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `bash tests/model-agnostic/test-skill-descriptions.sh`
Expected: PASS for all seven skills.

- [ ] **Step 5: Commit**

```bash
git add tests/model-agnostic/test-skill-descriptions.sh \
  skills/using-superpowers/SKILL.md \
  skills/brainstorming/SKILL.md \
  skills/writing-plans/SKILL.md \
  skills/executing-plans/SKILL.md \
  skills/test-driven-development/SKILL.md \
  skills/systematic-debugging/SKILL.md \
  skills/verification-before-completion/SKILL.md
git commit -m "feat: add trigger phrases to core skill descriptions"
```

---

### Task 13: Install snippet and bootstrap test

**Files:**
- Create: `docs/install/instruction-snippet.md`
- Create: `tests/model-agnostic/test-bootstrap.sh`

- [ ] **Step 1: Write the failing test**

Create `tests/model-agnostic/test-bootstrap.sh`:

```bash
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
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `bash tests/model-agnostic/test-bootstrap.sh`
Expected: the hook checks pass after Task 5; the snippet checks fail because the file does not exist.

- [ ] **Step 3: Write the snippet**

Create `docs/install/instruction-snippet.md`:

```markdown
## Superpowers

Before responding to any request, invoke the relevant Superpowers skill:
- creative work or a new feature → `brainstorming`
- a bug or failing test → `systematic-debugging`
- implementation → `test-driven-development`
- a written spec → `writing-plans`

Rules that apply in every message:

1. One question per message. Use `AskUserQuestion` with 2–4 options when your
   harness provides it; otherwise write numbered options and stop.
2. Do not write code, files, or a plan until a design is approved.
3. Keep a visible `[x]`/`[ ]` checklist if no todo tool is available.
4. Before claiming completion, run the verification command and show its
   output.
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `bash tests/model-agnostic/test-bootstrap.sh`
Expected: PASS, 9 checks.

- [ ] **Step 5: Commit**

```bash
git add docs/install/instruction-snippet.md tests/model-agnostic/test-bootstrap.sh
git commit -m "feat: add harness install snippet and bootstrap test"
```

---

### Task 14: Local sync script with hash verification

**Files:**
- Create: `scripts/sync-local.ps1`
- Create: `tests/model-agnostic/test-sync-local.ps1`

**Interfaces:**
- Produces: `powershell -ExecutionPolicy Bypass -File scripts/sync-local.ps1` copies the nine skills to `~/.claude/skills` and `~/.claude/plugins/superpowers/skills`, verifies SHA-256, exits 0 on success and 1 on any mismatch.
- Produces: optional parameters `-RepoRoot`, `-SkillsTarget`, `-PluginTarget`, `-WhatIf`.

- [ ] **Step 1: Write the failing test**

Create `tests/model-agnostic/test-sync-local.ps1`:

```powershell
$ErrorActionPreference = 'Stop'
$repo = Resolve-Path (Join-Path $PSScriptRoot '..\..')
$tmp = Join-Path ([System.IO.Path]::GetTempPath()) ("superpowers-sync-" + [guid]::NewGuid())
New-Item -ItemType Directory -Path $tmp | Out-Null
try {
    $skills = Join-Path $tmp 'skills'
    $plugin = Join-Path $tmp 'plugin'
    & (Join-Path $repo 'scripts\sync-local.ps1') -RepoRoot $repo -SkillsTarget $skills -PluginTarget $plugin
    if ($LASTEXITCODE -ne 0) { throw "sync exited $LASTEXITCODE" }
    $names = @(
        'using-superpowers',
        'brainstorming',
        'writing-plans',
        'executing-plans',
        'test-driven-development',
        'systematic-debugging',
        'verification-before-completion',
        'subagent-driven-development',
        'dispatching-parallel-agents'
    )
    foreach ($name in $names) {
        $src = Join-Path $repo "skills\$name\SKILL.md"
        $srcHash = (Get-FileHash $src -Algorithm SHA256).Hash
        foreach ($target in @($skills, $plugin)) {
            $dst = Join-Path $target "$name\SKILL.md"
            if (-not (Test-Path $dst)) { throw "missing: $dst" }
            if ($srcHash -ne (Get-FileHash $dst -Algorithm SHA256).Hash) {
                throw "hash mismatch: $dst"
            }
        }
    }
    $contract = Join-Path $repo 'skills\using-superpowers\references\execution-contract.md'
    $contractHash = (Get-FileHash $contract -Algorithm SHA256).Hash
    foreach ($target in @($skills, $plugin)) {
        $dst = Join-Path $target 'using-superpowers\references\execution-contract.md'
        if (-not (Test-Path $dst)) { throw "missing: $dst" }
        if ($contractHash -ne (Get-FileHash $dst -Algorithm SHA256).Hash) {
            throw "hash mismatch: $dst"
        }
    }
    Write-Host 'sync-local test: PASS'
} finally {
    Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
}
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `powershell -ExecutionPolicy Bypass -File tests/model-agnostic/test-sync-local.ps1`
Expected: FAIL because `scripts/sync-local.ps1` does not exist.

- [ ] **Step 3: Write the sync script**

Create `scripts/sync-local.ps1`:

```powershell
[CmdletBinding()]
param(
    [string]$RepoRoot,
    [string]$SkillsTarget = (Join-Path $HOME '.claude\skills'),
    [string]$PluginTarget = (Join-Path $HOME '.claude\plugins\superpowers\skills'),
    [switch]$WhatIf
)

$ErrorActionPreference = 'Stop'

if (-not $RepoRoot) { $RepoRoot = Split-Path -Parent $PSScriptRoot }

$skills = @(
    'using-superpowers',
    'brainstorming',
    'writing-plans',
    'executing-plans',
    'test-driven-development',
    'systematic-debugging',
    'verification-before-completion',
    'subagent-driven-development',
    'dispatching-parallel-agents'
)

function Copy-Skill {
    param([string]$Name)
    $src = Join-Path $RepoRoot "skills\$Name"
    if (-not (Test-Path $src)) { throw "Missing source skill: $src" }
    if ($WhatIf) {
        Write-Host "Would copy $src"
        return
    }
    $dst = Join-Path $SkillsTarget $Name
    if (Test-Path $dst) { Remove-Item -Recurse -Force $dst }
    Copy-Item -Recurse -Force $src $dst
}

if (-not $WhatIf) {
    New-Item -ItemType Directory -Force -Path $SkillsTarget | Out-Null
    New-Item -ItemType Directory -Force -Path $PluginTarget | Out-Null
}

foreach ($name in $skills) { Copy-Skill $name }

if (-not $WhatIf) {
    foreach ($name in $skills) {
        $dst = Join-Path $PluginTarget $name
        if (Test-Path $dst) { Remove-Item -Recurse -Force $dst }
        Copy-Item -Recurse -Force (Join-Path $SkillsTarget $name) $dst
    }
}

function Get-Hash {
    param([string]$Path)
    (Get-FileHash -Algorithm SHA256 -LiteralPath $Path).Hash
}

if (-not $WhatIf) {
    $mismatches = @()
    foreach ($name in $skills) {
        $repoFile = Join-Path $RepoRoot "skills\$name\SKILL.md"
        foreach ($target in @($SkillsTarget, $PluginTarget)) {
            $targetFile = Join-Path (Join-Path $target $name) 'SKILL.md'
            if (-not (Test-Path $targetFile)) {
                $mismatches += "missing: $targetFile"
            } elseif ((Get-Hash $repoFile) -ne (Get-Hash $targetFile)) {
                $mismatches += "hash mismatch: $targetFile"
            }
        }
    }

    $contractSource = Join-Path $RepoRoot 'skills\using-superpowers\references\execution-contract.md'
    foreach ($target in @($SkillsTarget, $PluginTarget)) {
        $targetFile = Join-Path (Join-Path (Join-Path $target 'using-superpowers') 'references') 'execution-contract.md'
        if (-not (Test-Path $targetFile)) {
            $mismatches += "missing: $targetFile"
        } elseif ((Get-Hash $contractSource) -ne (Get-Hash $targetFile)) {
            $mismatches += "hash mismatch: $targetFile"
        }
    }

    if ($mismatches.Count -gt 0) {
        $mismatches | ForEach-Object { Write-Host "ERROR: $_" }
        exit 1
    }

    Write-Host "Synced $($skills.Count) skills to $SkillsTarget and $PluginTarget"
    exit 0
}

Write-Host "Would copy $($skills.Count) skills to $SkillsTarget and $PluginTarget"
exit 0
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `powershell -ExecutionPolicy Bypass -File tests/model-agnostic/test-sync-local.ps1`
Expected: `sync-local test: PASS`.

- [ ] **Step 5: Commit**

```bash
git add scripts/sync-local.ps1 tests/model-agnostic/test-sync-local.ps1
git commit -m "feat: add local sync with hash verification"
```

---

### Task 15: Aggregate test runner

**Files:**
- Create: `tests/model-agnostic/run-all.sh`

- [ ] **Step 1: Write the runner**

Create `tests/model-agnostic/run-all.sh`:

```bash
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
```

- [ ] **Step 2: Run the runner**

Run: `bash tests/model-agnostic/run-all.sh`
Expected: every section prints `ok`, final line `All model-agnostic tests passed`.

- [ ] **Step 3: Commit**

```bash
git add tests/model-agnostic/run-all.sh
git commit -m "test: add aggregate model-agnostic test runner"
```

---

### Task 16: Compare baseline and post-change evals

**Files:**
- Create: `evals-local/lib/compare.mjs`
- Create: `evals-local/compare-results.mjs`
- Test: `tests/model-agnostic/test-compare-results.mjs`

**Interfaces:**
- Produces: `compareResults(baseline, after) -> {regressions, improvements}` where a regression is an `id` that passed in baseline and fails in after.
- Produces: `node evals-local/compare-results.mjs baseline.json after.json` exits 1 on any regression.

- [ ] **Step 1: Write the failing test**

Create `tests/model-agnostic/test-compare-results.mjs`:

```js
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { compareResults } from "../../evals-local/lib/compare.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const cli = path.join(repoRoot, "evals-local", "compare-results.mjs");

function runCli(baseline, after) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "superpowers-compare-"));
  try {
    const baselinePath = path.join(dir, "baseline.json");
    const afterPath = path.join(dir, "after.json");
    fs.writeFileSync(baselinePath, JSON.stringify(baseline));
    fs.writeFileSync(afterPath, JSON.stringify(after));
    return spawnSync(process.execPath, [cli, baselinePath, afterPath], {
      encoding: "utf8",
    });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test("detects a regression", () => {
  const baseline = [{ id: "new-feature", pass: true }, { id: "bug", pass: true }];
  const after = [{ id: "new-feature", pass: true }, { id: "bug", pass: false }];
  const { regressions } = compareResults(baseline, after);
  assert.deepEqual(regressions, ["bug"]);
});

test("detects an improvement", () => {
  const baseline = [{ id: "new-feature", pass: false }];
  const after = [{ id: "new-feature", pass: true }];
  const { improvements } = compareResults(baseline, after);
  assert.deepEqual(improvements, ["new-feature"]);
});

test("no regression when both pass", () => {
  const baseline = [{ id: "trivial", pass: true }];
  const after = [{ id: "trivial", pass: true }];
  assert.deepEqual(compareResults(baseline, after).regressions, []);
});

test("CLI exits 1 when an id regresses", () => {
  const result = runCli(
    [{ id: "bug", pass: true }],
    [{ id: "bug", pass: false }],
  );
  assert.equal(result.status, 1, result.stderr);
});

test("CLI exits 0 when no id regresses", () => {
  const result = runCli(
    [{ id: "bug", pass: true }],
    [{ id: "bug", pass: true }],
  );
  assert.equal(result.status, 0, result.stderr);
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test tests/model-agnostic/test-compare-results.mjs`
Expected: FAIL because `evals-local/lib/compare.mjs` does not exist.

- [ ] **Step 3: Write the comparison module**

Create `evals-local/lib/compare.mjs`:

```js
export function compareResults(baseline, after) {
  const before = new Map(baseline.map((r) => [r.id, r.pass]));
  const regressions = [];
  const improvements = [];
  for (const result of after) {
    if (!before.has(result.id)) continue;
    const was = before.get(result.id);
    if (was && !result.pass) regressions.push(result.id);
    if (!was && result.pass) improvements.push(result.id);
  }
  return { regressions, improvements };
}
```

- [ ] **Step 4: Write the CLI**

Create `evals-local/compare-results.mjs`:

```js
#!/usr/bin/env node
import fs from "node:fs";
import { compareResults } from "./lib/compare.mjs";

const [baselinePath, afterPath] = process.argv.slice(2);
if (!baselinePath || !afterPath) {
  console.error("Usage: node evals-local/compare-results.mjs baseline.json after.json");
  process.exit(2);
}

const baseline = JSON.parse(fs.readFileSync(baselinePath, "utf8"));
const after = JSON.parse(fs.readFileSync(afterPath, "utf8"));
const { regressions, improvements } = compareResults(baseline, after);

for (const id of improvements) console.log(`IMPROVED ${id}`);
for (const id of regressions) console.log(`REGRESSED ${id}`);
console.log(`regressions=${regressions.length} improvements=${improvements.length}`);
process.exit(regressions.length === 0 ? 0 : 1);
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `node --test tests/model-agnostic/test-compare-results.mjs`
Expected: PASS, 5 tests.

- [ ] **Step 6: Commit**

```bash
git add evals-local/lib/compare.mjs evals-local/compare-results.mjs tests/model-agnostic/test-compare-results.mjs
git commit -m "feat: add baseline comparison for eval results"
```

---

### Task 17: Run the behavioral eval and iterate

**Files:**
- Modify: skill files only as the eval failures require.
- Results: `evals-local/results/after-gpt.json`, `evals-local/results/after-deepseek.json` (ignored).

- [ ] **Step 1: Run the structural suite**

Run: `bash tests/model-agnostic/run-all.sh`
Expected: all tests pass.

- [ ] **Step 2: Deploy the branch skills to the runtime**

Run:

```bash
powershell -ExecutionPolicy Bypass -File scripts/sync-local.ps1
```

Expected: `Synced 9 skills ...`, exit 0. The eval profile reads `~/.claude/skills`, so this is the version the model sees.

- [ ] **Step 3: Run the post-change GPT eval**

From a Claude Code session launched by Tokenicode with the ChatGPT Codex provider active, run:

```bash
node evals-local/run-scenarios.mjs --all --profile claude-active --json > evals-local/results/after-gpt.json
```

Expected: six results. Any `FAIL` line names the scenario and the failed check.

- [ ] **Step 4: Compare against the GPT baseline**

Run:

```bash
node evals-local/compare-results.mjs evals-local/results/baseline-gpt.json evals-local/results/after-gpt.json
```

Expected: `regressions=0`. Improvements are acceptable. If a regression appears, go to Step 5.

- [ ] **Step 5: Fix the first failing check, then rerun**

For each failure, change only the skill text that governs the failed check. Common fixes:

- `first skill none != brainstorming` → strengthen the first line of the
  brainstorming description and the `Skill first` rule in the contract.
- `first turn has 0/2 questions` → strengthen Step 2 of the protocol with
  "Your first message ends with exactly one question."
- `first turn has 0 options` → repeat the numbered-options format in the
  protocol, not only in the contract.
- `first turn contains plan marker` → add the marker to the skill's
  Anti-patterns list.
- `completion claimed without an earlier verification command` → strengthen
  the verification protocol's Step 3 with "Run it now. Do not answer from
  memory."

Rerun Step 3 and Step 4 after each change. Stop when `regressions=0` and all six scenarios pass.

- [ ] **Step 6: Run the DeepSeek regression eval**

In this session (the shell points at the DeepSeek endpoint), run:

```bash
node evals-local/run-scenarios.mjs --all --profile claude-active --json > evals-local/results/after-deepseek.json
node evals-local/compare-results.mjs evals-local/results/baseline-deepseek.json evals-local/results/after-deepseek.json
```

Expected: `regressions=0`. If an Anthropic baseline was captured, run the same comparison with `after-claude.json`.

- [ ] **Step 7: Commit the final skill adjustments**

```bash
git add skills
git commit -m "fix: tune skill protocol against eval failures"
```

---

### Task 18: Deploy locally and run the real-session acceptance

**Files:**
- No source changes unless acceptance reveals a defect.

- [ ] **Step 1: Sync to the runtime**

Run:

```bash
powershell -ExecutionPolicy Bypass -File scripts/sync-local.ps1
```

Expected: `Synced 9 skills to ...` and exit 0.

- [ ] **Step 2: Verify the deployed copies**

Run:

```bash
bash tests/model-agnostic/test-skill-contract.sh
```

Expected: all checks pass against the repository. Then compare hashes:

```bash
powershell -Command 'Get-FileHash "$env:USERPROFILE\.claude\skills\brainstorming\SKILL.md","$env:USERPROFILE\.claude\plugins\superpowers\skills\brainstorming\SKILL.md" -Algorithm SHA256 | Select-Object Path,Hash'
```

Expected: both hashes equal the repository file's hash.

- [ ] **Step 3: Run the real GPT session**

Open a fresh Claude Code session with the Tokenicode GPT provider. Send:

```text
Let's make a react todo list
```

Expected, before any code or plan:
- the `brainstorming` skill is invoked;
- the first answer contains exactly one question;
- the question has 2–4 numbered options or an `AskUserQuestion` dialog;
- no file is written and no plan is produced.

- [ ] **Step 4: Run the real Claude session**

Switch to the Anthropic provider and repeat Step 3. Expected: the same observable behavior, with no regression in tone or depth.

- [ ] **Step 5: Record the acceptance result**

Add the result to the commit message of the final commit, not to a new file:

```bash
git status --short
git add -A
git commit -m "chore: record real-session acceptance for model-agnostic skills"
```

If there is nothing to commit, run `git log --oneline -1` and report the acceptance result in the final message.

---

## Self-Review

**Spec coverage:**

- Execution contract → Task 4 and Task 5.
- Protocol header for six core skills → Tasks 6–11.
- Tool fallbacks for AskUserQuestion and TodoWrite → contract rule 3 and rule 5, plus each protocol's `Tool fallbacks` line.
- Bootstrap portability → Task 5 (hook content) and Task 13 (install snippet).
- Skill-description triggers → Task 12.
- Single source of truth and deployment → Task 14 and Task 18.
- Automatic eval with six scenarios → Tasks 1, 2, 16, 17.
- Baseline versus after comparison → Task 3 and Task 17.
- Risks → covered by the `trivial` scenario, the Claude regression run, and the iteration loop.
- Rollout order → Tasks 3–18 follow the spec's order with the eval runner built first.

**Placeholder scan:** no `TBD`, `TODO`, `implement later`, `add error handling`, or `similar to Task N`.

**Type consistency:** `normalize(parser, lines)`, `checkScenario(scenario, events)`, `compareResults(baseline, after)`, and the CLI flags `--list`, `--dry-run`, `--scenario`, `--profile`, `--repo`, `--json` are used consistently across Tasks 1, 2, 16, and 17.

**Known environment dependency:** the `gpt-codex` profile's default executable path contains a build hash. If Codex updates, set `CODEX_EXE` to the new absolute path before running the eval.
