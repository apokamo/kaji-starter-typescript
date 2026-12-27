# AGENTS.md

## Project

Framework-neutral Node.js/TypeScript application starter managed by kaji.

This file is the only agent instruction file of the repository (there is no
`CLAUDE.md`); Claude Code, Codex, and other agents read it.

## Always apply

- Use Node 24.18.1 and npm 11.16.0; do not weaken exact pins or the lockfile.
- Validate external input with Zod at the boundary.
- Follow the [Development procedures](#development-procedures) for conventions,
  tests, the commit gate, and worktrees.
- Keep relative source imports ending in `.ts`; the build rewrites them to
  `.js`.
- Never share `node_modules`, `tools/kaji/.venv`, or `.tools` between worktrees.
- Use Conventional Commits and merge feature branches with `--no-ff`.

## Development procedures

The kaji skills find these four categories through
`.claude/skills/_shared/project-procedures.md`; people follow the same lines.
When you change a gate, change these lines too.

- develop: before writing code, read
  [docs/reference/typescript-standards.md](docs/reference/typescript-standards.md).
  The skills call `kaji` by its bare name. A workflow started with
  `./scripts/kaji run` already has it on `PATH`; in a session you started
  yourself, run `export PATH="$PWD/tools/kaji/.venv/bin:$PATH"` once in the
  repository root.
- test: `make test` (by size: `make test-small`, `make test-medium`,
  `make test-large`). Write tests first and give every Vitest case exactly one
  `small`, `medium`, or `large` tag:
  [docs/dev/testing-convention.md](docs/dev/testing-convention.md). Checks for a
  kind of change: docs → `make verify-docs`, workflow YAML →
  `make validate-workflows`, CI and packaging → `make verify-static`
- commit: before every commit that includes code changes, run `make check`. It
  is non-destructive and offline after `make setup`. It may be skipped for
  commits that contain only Markdown; run `make verify-docs` for those. Change
  types:
  [docs/dev/change-types-and-gates.md](docs/dev/change-types-and-gates.md)
- worktree: run `make setup` in every new worktree. It is safe to repeat.
  Details: [docs/dev/git-workflow.md](docs/dev/git-workflow.md)

## Routing

- TypeScript rules:
  [docs/reference/typescript-standards.md](docs/reference/typescript-standards.md)
- Testing: [docs/dev/testing-convention.md](docs/dev/testing-convention.md)
- kaji lifecycle: [docs/dev/kaji-workflow.md](docs/dev/kaji-workflow.md)
- Worktrees: [docs/dev/git-workflow.md](docs/dev/git-workflow.md)
- Skills: `.claude/skills/` (exposed to other agents through `.agents/skills/`).
  They write human-readable output in the language of `[output] language` in
  `.kaji/config.toml`
  ([output-language.md](.claude/skills/_shared/output-language.md)).
- `.kaji/wf/official/`, the official skills, `.claude/agents/`, and
  `.kaji/docs/` are unmodified copies of the assets that kaji ships. Put project
  rules in this file and `docs/`, and your own workflows in `.kaji/wf/custom/`.
