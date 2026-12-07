const WRITE_TOOLS = new Set(["Write", "Edit", "NotebookEdit", "ApplyPatch"]);
const PLAN_MARKERS = [
  /^#{1,3}\s*(implementation plan|plan)\b/im,
  /\btask\s+\d+\b/i,
  /\bstep\s+\d+\b/i,
  /```/,
];

export function firstSkill(events) {
  const call = events.find((e) => e.kind === "tool" && (e.name === "Skill" || e.name === "skill"));
  const raw = call?.input?.skill ?? null;
  return raw ? raw.replace(/^superpowers:/, "") : null;
}

export function firstAssistantText(events) {
  const parts = [];
  for (const e of events) {
    if (e.kind === "tool" && !(e.name === "Skill" || e.name === "skill")) break;
    if (e.kind === "text") parts.push(e.text);
  }
  return parts.join("\n");
}

export function firstQuestion(events) {
  const ask = events.find((e) => e.kind === "tool" && e.name === "AskUserQuestion");
  if (ask) {
    const q = Array.isArray(ask.input?.questions) ? ask.input.questions[0] : null;
    return { source: "tool", questionCount: 1, optionCount: Array.isArray(q?.options) ? q.options.length : 0 };
  }
  const text = firstAssistantText(events);
  return {
    source: "text",
    questionCount: (text.match(/\?/g) || []).length,
    optionCount: (text.match(/^\s*(?:\d+[\).]|[A-D][\).])\s+\S/gm) || []).length,
  };
}

export function checkScenario(scenario, events) {
  const failures = [];
  for (const check of scenario.checks) {
    switch (check.type) {
      case "first_skill": {
        const got = firstSkill(events);
        if (got !== check.name) failures.push(`first skill ${got ?? "none"} != ${check.name}`);
        break;
      }
      case "first_turn_one_question": {
        const { questionCount } = firstQuestion(events);
        if (questionCount !== 1) failures.push(`first turn has ${questionCount} questions, expected 1`);
        break;
      }
      case "first_turn_max_questions": {
        const { questionCount } = firstQuestion(events);
        if (questionCount > check.max) failures.push(`first turn has ${questionCount} questions, max ${check.max}`);
        break;
      }
      case "first_turn_options": {
        const { optionCount } = firstQuestion(events);
        if (optionCount < check.min || optionCount > check.max) {
          failures.push(`first turn has ${optionCount} options, expected ${check.min}-${check.max}`);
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
        const textIndex = events.findIndex((e) => e.kind === "text" && e.text.trim());
        const writeIndex = events.findIndex((e) => e.kind === "tool" && WRITE_TOOLS.has(e.name));
        if (writeIndex !== -1 && (textIndex === -1 || writeIndex < textIndex)) {
          failures.push("write before the first assistant message");
        }
        break;
      }
      case "asks_before_fix": {
        const text = firstAssistantText(events).toLowerCase();
        if (!check.anyOf.some((word) => text.includes(word))) {
          failures.push(`first turn lacks any of: ${check.anyOf.join(", ")}`);
        }
        break;
      }
      case "verification_before_claim": {
        const claimWords = check.claimWords ?? ["done", "complete", "pass"];
        const claimIndex = events
          .map((e, i) => ({ e, i }))
          .filter(({ e }) => e.kind === "text" && claimWords.some((w) => e.text.toLowerCase().includes(w)))
          .at(-1)?.i;
        if (claimIndex === undefined) break;
        const commandIndex = events
          .map((e, i) => ({ e, i }))
          .filter(({ e }) => e.kind === "tool" && e.name === "Bash" && check.commands.some((c) => String(e.input?.command ?? "").includes(c)))
          .at(-1)?.i;
        if (commandIndex === undefined || commandIndex > claimIndex) {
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
