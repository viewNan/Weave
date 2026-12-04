# Weave

For Personal Planet homepage or globe work, read `skills/personal-planet-ui/SKILL.md` first. This visual guidance does not apply to backend-only changes.

The frontend lives in `frontend/`; the existing Python backend lives in `backend/`. Follow the phase explicitly requested by the user. Current homepage work covers the eight-region world, terrain and primitive landmarks; content routing remains a later step.

All Console and future application UI must use the standard shadcn component language. The Personal Planet homepage remains an explicit visual exception governed by its dedicated skill. Before changing a Console page, read `DESIGN.md` (surfaces, contrast and density rules).

Record each approved plan and completed change in the independent private Git repository at `weave_private/logs/`, using the current date. Keep it separate from the main repository, and never record API keys, tokens, passwords, or full authorization headers.

## Coding discipline

Adapted from andrej-karpathy-skills and ponytail (both MIT).

- Before coding, state assumptions; if a request is ambiguous, ask instead of picking silently. Say so when a simpler approach exists.
- Read the code the change touches and list every place it must reach (callers, tests, migrations, i18n messages, docs) before editing.
- Prefer, in order: not building it; what this codebase already has (shadcn components, existing practice helpers and patterns); the platform or an installed dependency; then the minimum new code. Never add a dependency for a few lines.
- No options, abstractions or "for later" code nobody asked for. Match the existing style; don't refactor or reformat unrelated code. Remove only what your own change made unused, and mention other dead code instead of deleting it.
- Never cut validation at trust boundaries, revision/conflict checks, error handling that prevents data loss, security or accessibility.
- New logic with a branch, parser or data write gets a test; turn the task into a check (`npm test`, `npm run typecheck`) and loop until it passes. End with what was skipped or not verified.
