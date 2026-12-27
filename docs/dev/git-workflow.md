# Git and worktrees

Create feature changes in a worktree and merge with `--no-ff`. The skills run
`make setup` in each new worktree before they test or commit (the `worktree`
procedure of `AGENTS.md`). Do not symlink `node_modules`, `tools/kaji/.venv`, or
`.tools` from another checkout.
