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
