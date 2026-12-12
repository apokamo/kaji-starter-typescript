# Shared skill rules

Consumer skills use `./scripts/kaji` as the only kaji entry point and refer to
the starter-owned workflows under `.kaji/wf/custom/`. They validate the
clean-only TypeScript baseline with
`node scripts/baseline-precheck.ts --worktree [worktree_dir] --issue [issue_id] --validate`
and use `make check` as the pre-commit quality gate.

Skills must not assume a root Python project, a shared dependency directory, or
known-failure baseline comparison. Worktree paths are resolved absolutely from
the Issue metadata.

Agent steps run under a hard attempt deadline exposed as `attempt_deadline_utc`
and `step_timeout_seconds`. Long-running skills check the remaining time, finish
external side effects first, and save the verdict last; `issue-implement` Step
1.5 owns the pre-deadline checkpoint, and `issue-design` / `issue-review-design`
own the long-running acceptance placement rule.

Agent steps never write `verdict_path` directly. They post the work report
first, print the `---VERDICT---` block, and publish the verdict last with the
`kaji verdict publish` command shown in the prompt, which validates it and
writes it atomically.

Diff ranges, the issue-start worktree base, and the baseline implementation
check use `<git_remote>/<default_branch>` (from `provider.github.git_remote` and
`provider.github.default_branch`, `origin/main` by default), never the local
default branch, which can lag behind the remote.

Temporary files go under `[skill_tmp_dir]`, resolved once with
`.claude/skills/_shared/skill-tmp-resolve.md`; skills never write fixed names
under the shared `/tmp`.

Every skill used by a Codex step needs `.agents/skills/<skill>/SKILL.md`
somewhere between the step workdir and the Git repository root (normally the
root `.agents/skills/`); `kaji run` and `kaji validate` preflight reject a
missing link. Keep one `.agents/skills/<skill>` symlink per
`.claude/skills/<skill>` directory, which `make verify-static` enforces.

Review cycles share one rebuttal contract, `.claude/skills/_shared/rebuttal.md`.
Fix skills (`issue-fix-ready`, `issue-fix-design`, `issue-fix-code`,
`i-doc-fix`, `pr-fix`) answer every row of the latest RETRY report's
remaining-items table with a disposition table (`同意` or `反論`) and the
before/after versions. Verify skills and re-reviews judge each row with the
shared result categories, and their new findings are limited to regressions
introduced by the fix: `issue-verify-code` only records them, the other verify
skills include them in the verdict. Findings unrelated to both the earlier
findings and the fix are reported, not judged. From the second `BACK` on,
`i-dev-final-check` and `i-doc-final-check` limit the reasons they may send work
back for, and `issue-design`, `issue-implement`, and `i-doc-update` answer a
final-check send-back with a disposition table.

## Output language

Skills are written in English. Human-readable output (Issue and PR text,
comments, design documents, and verdict `reason` / `evidence` / `suggestion`
text) follows `[output] language` in `.kaji/config.toml` (`en` by default), read
with `./scripts/kaji config output-language`. Machine-matched tokens such as
verdict markers, `---VERDICT---` blocks, follow-up markers, the check-timing
lines, and the `- **Route**:` line (existing comments may have `- **経路**:`;
skills read both) are never translated. The source of truth is
`.claude/skills/_shared/output-language.md`.

## Verdict markers

Judgment comments carry a first-line marker
`<!-- kaji-verdict: step=<step> status=<STATUS> -->`, added by
`./scripts/kaji issue comment --verdict-step <step> --verdict-status <STATUS>`.
`./scripts/kaji issue resolve-verdict` and the runner's comment fallback use it
to identify the producing step, so a producer attaches it for every status,
including PASS.

- Producers: `issue-review-ready`, `issue-fix-ready`, `issue-design`,
  `issue-review-design`, `issue-fix-design`, `issue-verify-design`,
  `issue-implement`, `issue-review-code`, `issue-fix-code`, `issue-verify-code`,
  `i-dev-final-check`, `i-doc-update`, `i-doc-review`, `i-doc-fix`,
  `i-doc-verify`, `i-doc-final-check`, `issue-start`, and `issue-close`.
- `issue-start` and `issue-close` post their report only on success, so they
  always pass `--verdict-status PASS`; on ABORT they post no comment and print
  the verdict to stdout.
- `issue-fix-ready` also consumes the review-ready judgment. It selects only the
  latest comment whose first line starts with
  `<!-- kaji-verdict: step=review-ready ` and validates the whole line with the
  marker grammar, rejecting duplicate meta keys. A missing marker, a malformed
  latest marker, or a latest status other than RETRY is ABORT; it never falls
  back to an older RETRY or to heading search.
