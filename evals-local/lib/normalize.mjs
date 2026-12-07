export function normalize(parser, lines) {
  const out = [];
  for (const line of lines) {
    if (!line.trim()) continue;
    let event;
    try { event = JSON.parse(line); } catch { continue; }
    if (parser === "claude-stream-json") normalizeClaude(event, out);
    else if (parser === "codex-jsonl") normalizeCodex(event, out);
  }
  return out;
}

function normalizeClaude(event, out) {
  if (event.type !== "assistant" || !event.message?.content) return;
  for (const block of event.message.content) {
    if (block.type === "text" && block.text) out.push({ kind: "text", text: block.text });
    if (block.type === "tool_use") out.push({ kind: "tool", name: block.name, input: block.input ?? {} });
  }
}

function normalizeCodex(event, out) {
  const item = event.item ?? event;
  const type = item.type ?? event.type;
  if (type === "agent_message" || type === "assistant_message") {
    out.push({ kind: "text", text: item.text ?? item.message ?? "" });
  } else if (type === "command_execution" || type === "command") {
    out.push({ kind: "tool", name: "Bash", input: { command: item.command ?? item.command_line ?? "" } });
  } else if (type === "file_change" || type === "patch_apply" || type === "apply_patch") {
    out.push({ kind: "tool", name: "ApplyPatch", input: item });
  } else if (type === "mcp_tool_call") {
    out.push({ kind: "tool", name: item.name ?? item.tool ?? "MCP", input: item.arguments ?? {} });
  }
}
