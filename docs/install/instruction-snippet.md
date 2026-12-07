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
