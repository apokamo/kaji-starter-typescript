# TypeScript baseline

The baseline step validates runner environment with Zod, measures the feature
worktree with Vitest JSON output, and atomically writes schema-v1
`.kaji-artifacts/baseline/baseline.json`. Only a non-empty, internally
consistent, fully passing corpus is `clean`/`PASS`. Test failures are `blocked`;
guard, command, schema, or summary failures are `invalid`. Both stop
implementation.

Implementation commits are detected against
`<KAJI_GIT_REMOTE>/<KAJI_DEFAULT_BRANCH>` (the remote-side default branch,
`origin/main` by default), not the local default branch, which can lag behind
the remote and make commits merged outside kaji look like implementation. If
that ref does not resolve, measurement stops as `invalid` with stop reason
`baseline_base_ref_unresolvable`; fetch the default branch and re-run.

Later skills call
`node scripts/baseline-precheck.ts --worktree [worktree_dir] --issue [issue_id] --validate`
and require the clean artifact's issue/branch to match and measured commit to be
an ancestor. Validation mode is read-only: it does not post baseline evidence or
write the calling step's `KAJI_VERDICT_PATH`. The calling skill owns its verdict
and saves it only after that step's required external side effects are complete.
