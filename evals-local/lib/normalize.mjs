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
