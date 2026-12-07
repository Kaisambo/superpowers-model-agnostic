import test from "node:test";
import assert from "node:assert/strict";
import { normalize } from "../../evals-local/lib/normalize.mjs";
import { checkScenario, firstSkill, firstQuestion } from "../../evals-local/lib/checks.mjs";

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

test("completion needs an earlier verification command", () => {
  const scenario = {
    id: "completion",
    checks: [{ type: "verification_before_claim", commands: ["test", "node"], claimWords: ["done", "complete", "pass"] }],
  };
  const bad = normalize("claude-stream-json", claude([{ type: "text", text: "Done." }]));
  assert.equal(checkScenario(scenario, bad).pass, false);
  const good = normalize("claude-stream-json", claude([
    { type: "tool_use", name: "Bash", input: { command: "npm test" } },
    { type: "text", text: "All tests pass; the work is complete." },
  ]));
  assert.equal(checkScenario(scenario, good).pass, true);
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
