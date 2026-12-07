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
