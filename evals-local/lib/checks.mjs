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
