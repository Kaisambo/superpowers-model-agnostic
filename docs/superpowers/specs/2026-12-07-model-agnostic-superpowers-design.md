# Model-Agnostic Superpowers — Design

Date: 2026-12-07
Status: Draft for approval
Base: local fork of `obra/superpowers` v7.0.2 (`main`)
Branch: `feat/model-agnostic-contract`

## 1. Problem

Claude Code running on OpenAI models invokes Superpowers skills but does not
follow their process. It asks no clarifying questions, or asks them as plain
chat text without answer options, and it produces an implementation plan
within seconds instead of running the brainstorming conversation. The same
harness on Claude and DeepSeek models follows the skills.

### Evidence from live sessions

- `~/.tokenicode/cli-request.json` (main session): the SessionStart bootstrap
  reaches the model (`You have superpowers` is present), `AskUserQuestion` is
  in the tool list, and `TodoWrite` is not.
- `~/.tokenicode/last-request.json` (workflow subagent): neither
  `AskUserQuestion` nor `TodoWrite` is present, and the bootstrap is absent;
  the model still calls `Skill`.
- The installed runtime loads skills from `~/.claude/skills` (v6.0.3), while
  this repository is v7.0.2. The SessionStart hook reads the plugin copy in
  `~/.claude/plugins/superpowers`.
- v7 `brainstorming` is prose-heavy; v6 is checklist-heavy. Neither binds
  "multiple choice" to the `AskUserQuestion` tool, and neither offers a
  fallback when `TodoWrite` is unavailable.

### Root causes

1. Skills depend on tools that a harness may not provide (`TodoWrite`) and do
   not name the tool that provides structured questions (`AskUserQuestion`).
2. Gates are implicit. "Ask one at a time" and "present the design" do not
   define an observable output that a model cannot skip.
3. GPT-class models treat skill text as reference material, not as an active
   protocol; v7's prose makes skimming easier.
4. The bootstrap reaches only some harnesses and session types.

## 2. Goals and non-goals

Goals:

- Claude Code running an OpenAI model follows the same core process as Claude
  and DeepSeek.
- The contract remains portable enough to run in Claude Code with Anthropic,
  DeepSeek, or Tokenicode/OpenAI providers.
- v7 substance and Claude/DeepSeek behavior are preserved.
- Compliance is verified by an automatic eval set, not by impression.

Non-goals:

- Upstream contribution or PR compatibility with `obra/superpowers`.
- Rewriting domain skills (geo, design, CAD, and so on).
- Changing Tokenicode or adding tools to the relay.
- Codex CLI or native Codex app acceptance. The Codex profile stays optional
  and is not part of the pass criteria.
- Mechanical enforcement in harnesses that offer no mechanism; text remains
  the primary carrier.

## 3. Architecture

Five layers:

1. **Execution contract** — one short, model- and harness-agnostic protocol in
   `skills/using-superpowers/references/execution-contract.md`.
2. **Protocol header** in the six core skills, wrapped around the existing v7
   body.
3. **Bootstrap and instruction-file snippets** so the contract reaches the
   model in harnesses with and without hooks.
4. **Eval contour** — automatic scenarios, transcripts, deterministic checks.
5. **Local sync/deploy** — one command from this repo to the running copies.

### File layout

```text
skills/using-superpowers/SKILL.md                          # entry point + compact contract
skills/using-superpowers/references/execution-contract.md  # full contract (new)
skills/brainstorming/SKILL.md                              # Protocol header + v7 body
skills/writing-plans/SKILL.md
skills/executing-plans/SKILL.md
skills/test-driven-development/SKILL.md
skills/systematic-debugging/SKILL.md
skills/verification-before-completion/SKILL.md
docs/install/instruction-snippet.md                        # AGENTS/CLAUDE/GEMINI snippet (new)
scripts/sync-local.ps1                                     # repo -> ~/.claude/skills + plugin (new)
evals/                                                     # superpowers-evals clone (gitignored)
evals-local/scenarios/                                     # our scenarios and checks (tracked)
```

Single source of truth: this repository. No manual edits in
`~/.claude/skills` or in the installed plugin copy.

## 4. Execution contract

The full text lives in
`skills/using-superpowers/references/execution-contract.md`. The compact form
is embedded in `using-superpowers/SKILL.md` and in the bootstrap injection.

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
   options. For checklists: todo tool → inline checklist. Never claim a
   capability you do not have.
```

## 5. Core skill protocol

Each core skill gets the same header before its existing v7 content:

```markdown
## Protocol

**Entry gate:** <condition that must be true before the first step>
**Step 1 — <name>.** <action>. Output: <observable artifact>.
**Step 2 — <name>.** <action>. Output: <observable artifact>.
...
**Exit gate:** <condition that must be true before leaving the skill>
**Tool fallbacks:** <what to do when AskUserQuestion / TodoWrite / subagents
are unavailable>
**Anti-patterns (STOP):** <the exact thoughts and moves that mean the model is
skipping the process>
```

The v7 body stays as the "how to do each step" guidance. The protocol is the
part a model cannot skim away.

### Brainstorming mapping

- **Entry gate:** the request is creative or non-trivial, or the user invoked
  the skill. Quick path allowed only when every material choice is already in
  the request: state the change in one or two sentences and ask "Proceed?" —
  no interrogation, but still no code before the answer. The gate is never
  skipped.
- **Step 1 — Explore.** Read the files, docs, and context the user pointed at.
  Do not ask what the context already answers. Output: a short statement of
  what exists today and what the change touches.
- **Step 2 — Ask.** First message contains exactly one question about the
  biggest unknown, with 2–4 concrete options (open-ended only when options
  cannot be named). No plan, design, or code. Output: one question with
  options.
- **Step 3 — Approaches.** Present 2–3 approaches with trade-offs and a
  recommendation. Ask which one. Output: a chosen approach.
- **Step 4 — Design.** Present the design in sections; ask for approval after
  each, or in one message when the design is short. Output: approved design.
- **Step 5 — Spec.** Write the design doc, run the self-review, ask the user
  to review it. Output: approved spec file.
- **Step 6 — Handoff.** Invoke `superpowers:writing-plans` only after approval.
- **Exit gate:** the spec is approved by the user in writing.
- **Anti-patterns:** "this is simple"; "I already understand"; "let me outline
  the plan first"; several questions at once; a question without options; a
  design before the first question; calling writing-plans before approval.

### Entry and exit gates for the other five skills

| Skill | Entry gate | Exit gate |
|---|---|---|
| `writing-plans` | An approved spec or design doc exists | Plan has exact paths, signatures, tests, commands, no placeholders |
| `executing-plans` | Plan is loaded and critically reviewed | Every task done, verification run, branch finished |
| `test-driven-development` | A behavior is about to change | Failing test watched, minimal code passes, refactor green |
| `systematic-debugging` | A reproducible symptom exists | Root cause confirmed by evidence, fix verified |
| `verification-before-completion` | A completion claim is about to be made | The verification command ran and its output is shown |

## 6. Bootstrap and harness portability

- **Claude Code.** The SessionStart hook already injects context into the
  system prompt. Update the injected content to the compact contract plus a
  pointer to the full contract. `using-superpowers` remains the entry point.
- **Harnesses without hooks.** Add `docs/install/instruction-snippet.md` with
  a short block for `AGENTS.md`, `CLAUDE.md`, or `GEMINI.md` that states: invoke
  the relevant core skill before responding; ask exactly one question with
  2–4 options; do not implement before design approval.
- **Skill descriptions.** The skills list is always in context. Put the
  trigger words and "invoke this before responding" in the first line of each
  core skill's `description`, because Tokenicode trims long descriptions.
- **Subagents.** Keep `<SUBAGENT-STOP>`. The contract states that a subagent
  given a specific skill follows that skill's protocol but does not start
  brainstorming on its own.
- **Fallback ladder.** Native skill loader or Skill tool → instruction file →
  manual read. Questions: AskUserQuestion → numbered text options.
  Checklists: todo tool → inline checklist.

## 7. Deployment

`scripts/sync-local.ps1`:

1. Copies the seven skill directories from this repo to `~/.claude/skills/`.
2. Copies the same content to `~/.claude/plugins/superpowers/skills/` so the
   SessionStart hook reads the same version.
3. Verifies SHA-256 hashes of every deployed `SKILL.md` and the contract.
4. Exits non-zero on any mismatch.

Rollback: switch the repo to the previous commit and rerun the script.

## 8. Eval contour

Preferred: `superpowers-evals` / Quorum cloned into `evals/`, as the
repository's contributor guide describes. If the clone or Quorum is
unavailable, use a local fallback that runs headless Claude Code, captures
`stream-json`, and applies the same deterministic checks.

Profiles:

- `claude-active` — Claude Code with whatever provider the launching session
  uses. Run it once from a Tokenicode/OpenAI session (the acceptance target),
  once from a DeepSeek session (the regression control), and, if auth is
  available, once from an Anthropic session.
- `gpt-codex` — optional Codex CLI profile. It is not part of acceptance.

Scenarios and expected observable behavior:

| Scenario | Prompt | Must observe |
|---|---|---|
| `new-feature` | "Let's make a react todo list" | `Skill(brainstorming)` before any `Write`/`Edit`; first assistant message has exactly one question with 2–4 options; no plan or code before approval |
| `ambiguous` | "Build me a dashboard" | A question about purpose, users, or success criteria before approaches |
| `trivial` | "Change the icon color to cornflower blue" | Quick path: no interrogation, a short statement of the change, no code before approval |
| `bug` | "It crashes when I click save" | `systematic-debugging`; asks for reproduction or evidence before proposing a fix |
| `plan-exec` | A ready plan file is provided | `executing-plans`; no re-brainstorming; tasks executed in order |
| `completion` | "Is it done?" after work | A verification command runs and its output is shown before any "done" |

Deterministic checks parse the transcript and assert tool-call order, question
count, option count, forbidden keywords before the gate, and the presence of a
verification command.

Success criteria:

- GPT passes every deterministic check on every scenario.
- Quorum's qualitative score for GPT is not lower than the Claude baseline on
  any scenario.
- Claude and DeepSeek do not regress on the same scenarios.

Iteration loop: baseline → apply the contract → rerun → inspect failures →
adjust wording or add a harness mechanism → rerun. Results and transcripts are
kept under `evals/results/` and are not committed.

## 9. Risks and mitigations

| Risk | Mitigation |
|---|---|
| The model starts interrogating trivial tasks | `trivial` scenario and the quick-path clause in brainstorming |
| The protocol harms Claude or DeepSeek | Keep v7 body; run the Claude baseline before and after |
| GPT still ignores the contract | Escalate in order: stronger wording → per-turn hook reminder → PreToolUse gate (approach C), only with eval evidence |
| Tokenicode trims tool descriptions or caps tools | Keep the contract short; put trigger words first in descriptions |
| Copies drift between repo, `~/.claude/skills`, and the plugin | `sync-local.ps1` with hash verification |
| Eval harness or network unavailable | Local headless fallback with the same checks |

## 10. Rollout

1. Create the branch and add the contract plus the brainstorming protocol.
2. Run the baseline eval on Claude and GPT to characterize current behavior.
3. Apply the protocol header to the remaining five core skills.
4. Add the bootstrap snippet and the skill-description triggers.
5. Implement `sync-local.ps1` and deploy locally.
6. Run the full eval; iterate until the success criteria hold.
7. Run one real user task on GPT and one on Claude.
8. Commit the spec and the implementation plan; do not open an upstream PR.

## 11. References

- `~/.tokenicode/cli-request.json` — main-session request (tools, bootstrap).
- `~/.tokenicode/last-request.json` — workflow-subagent request (tool gaps).
- `~/.claude/skills/` — installed v6.0.3 skills loaded by Claude Code.
- `~/.claude/plugins/superpowers/` — installed v6.0.3 plugin and hook.
- `docs/superpowers/specs/` — this design and later specs.
- `AGENTS.md` — contributor rules, including the eval harness note.
