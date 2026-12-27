# kaji TypeScript Starter

Application-first, framework-neutral Node.js/TypeScript starter with kaji
workflows, typed linting, Vitest S/M/L tests, coverage, and reproducible tools.

## Start

1. Create a repository with **Use this template**.
2. Select Node 24.18.1 and npm 11.16.0, and install the
   [GitHub CLI](https://cli.github.com/) and [jq](https://jqlang.org/) (the
   workflow skills call `jq` from shell steps; check with `jq --version`).
3. Run `make setup && make check`.
4. Rename `starter-app` in `package.json` and update the repository owner/name
   in `.kaji/config.toml` together.
5. Optionally choose another profile of `.kaji/config.toml` for the workflows:
   `codex-only`, `default` (Claude Code creates, Codex reviews), or `thorough`
   (Claude Code with higher effort). Set `[execution] profile` there and commit
   it, or pass `--profile <name>` to one `./scripts/kaji run`.
6. After `gh auth login`, run
   `./scripts/kaji init --profile claude-only --setup-labels` once (use the
   profile you chose). GitHub labels are not copied by **Use this template**,
   and the workflows depend on the `type:*` and `kaji:incident*` labels this
   command creates. It leaves shared files and existing labels as they are and
   writes your profile to the ignored `.kaji/config.local.toml`. Then check the
   setup with `./scripts/kaji doctor`.
7. Optionally set `[output] language` in `.kaji/config.toml` (default `en`) to
   the language agents should write Issue comments, PR text, and design
   documents in, for example `ja`.

Agent instructions live only in `AGENTS.md`. Claude Code reads `AGENTS.md` from
v2.1.277 (v2.1.281 for some sessions, such as Amazon Bedrock or telemetry
disabled). With the default Project instructions setting
(`claude-md-or-agents-md`) it does not read `AGENTS.md` when a `CLAUDE.md`
exists in the working folder or above, so do not add one (or choose
`claude-md-and-agents-md` in `/config`). See kaji's
[Prerequisites](https://github.com/apokamo/kaji/blob/v0.29.0/README.md#prerequisites).

The pristine `starter-app` identity is valid and immediately runnable:

```bash
npm run dev
npm run build
npm start
```

Use `./scripts/kaji` for every kaji command. Development uses
`.kaji/wf/official/dev.yaml` with the GitHub provider, the only provider kaji
supports since v0.23.0 removed the local provider. After the PR is created, the
workflow waits up to about a minute for a Codex auto-review; without that bot it
continues with the bundled `/kaji-review` skill.

See the [documentation index](docs/README.md) and
[Japanese README](README.ja.md). Report starter problems in the
[kaji issue tracker](https://github.com/apokamo/kaji/issues).
