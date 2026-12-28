# AGENTS

Follow the global agent rules: https://raw.githubusercontent.com/BadBagel47/agent-rules/main/AGENTS.md
If the link cannot be read, fetch AGENTS.md from the repo BadBagel47/agent-rules via GitHub instead. If neither works, say so immediately.

- Current state, decisions and next steps: [HANDOFF.md](HANDOFF.md)
- Backlog: [BACKLOG.md](BACKLOG.md)
- Background, sound requirements and test plan: [docs/plan.md](docs/plan.md)

## Project rules

- This repo is public. Never commit recordings, clips or processed versions of them, and no names of the people in the podcast. Test audio from the podcast stays outside the repo.
- Every dependency, including model weights, must be free of charge and allow both commercial use and redistribution in an open source project. Record the licence before it is added.
- Nothing that is already on screen may fade in again, blink or jump when something else changes. Lists are drawn with `keepRows` (js/keep.js), and new controls are added to tests/steady.py, which is run before every push that touches the interface (approved by the user 2026-12-28).
