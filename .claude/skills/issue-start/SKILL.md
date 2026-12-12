---
description:
  Use when starting work on an Issue. Sets up an isolated development
  environment in a worktree and adds metadata to the Issue body
name: issue-start
---

# Issue Start

Sets up the worktree for starting work on an Issue and adds metadata to the
Issue body.

Write human-readable output in the output language: follow
[_shared/output-language.md](../_shared/output-language.md).

## When to use

| Timing                                         | Use this skill |
| ---------------------------------------------- | -------------- |
| Starting an Issue with code / document changes | ✅ Required    |
| Design only (no file changes)                  | ⚠️ Optional    |
| Investigation / research only                  | ❌ Not needed  |

**Important**: when you create a PR or need commits for an Issue, use this skill
instead of `git branch`.

## Arguments

```
$ARGUMENTS = <issue_id>
```

- `issue_id` (required): Issue number (for example 247 / `gh:153`)

The second argument is **removed**. The branch prefix is decided automatically
from `branch_prefix` returned by `./scripts/kaji issue context` (priority:
`type:*` label → `chore` fallback).

## Naming rules

Use `branch_name` / `worktree_dir` as they are, taken from the output of
`./scripts/kaji issue context <issue_id>` (the kaji-side resolution is the
source of truth).

- **Branch name**: `<branch_prefix>/<issue_id>` (for example `fix/247`)
- **Directory**: `<repo_root>/../kaji-<branch_prefix>-<issue_id>` (for example
  `../kaji-fix-247`)

## Steps

### Step 0: Check the arguments

Get `issue_id` from `$ARGUMENTS`. If a second argument (the old `prefix`) is
passed, output an **ABORT** verdict, stop, and tell the user it was removed (the
prefix is now derived only from the `type:*` label).

### Step 1: Get the context source of truth

To avoid depending on a system `jq` binary, use `-q` of
`./scripts/kaji issue context`:

```bash
PREFIX=$(./scripts/kaji issue context [issue_id] -q '.branch_prefix')
BRANCH=$(./scripts/kaji issue context [issue_id] -q '.branch_name')
WT=$(./scripts/kaji issue context [issue_id] -q '.worktree_dir')
REMOTE=$(./scripts/kaji issue context [issue_id] -q '.git_remote')
BASE=$(./scripts/kaji issue context [issue_id] -q '.default_branch')
```

`worktree_dir` is returned as an absolute path. `git_remote` / `default_branch`
are the values resolved from the provider settings (`provider.<type>.git_remote`
/ `provider.<type>.default_branch`). The steps below use these 5 variables.

### Step 2: Create the branch and the worktree

The base of the worktree is **`$REMOTE/$BASE` right after the fetch** (the
remote default branch, which is the base of the PR). The local `$BASE` is only a
cache of the remote; when the remote moved outside kaji (a merge in the GitHub
UI, a push from another machine, and so on) it is stale, so it is not used as
the base.

From the root of the main repository, run the following block as is, once:

```bash
# kaji-issue-start-worktree
MAIN_REPO=$(git rev-parse --show-toplevel) || exit 1
git -C "$MAIN_REPO" fetch "$REMOTE" "$BASE" || { echo "error: git fetch $REMOTE $BASE failed" >&2; exit 1; }
FETCHED=$(git -C "$MAIN_REPO" rev-parse --verify --quiet "FETCH_HEAD^{commit}") || { echo "error: FETCH_HEAD is not resolvable after fetch" >&2; exit 1; }
TRACKING=$(git -C "$MAIN_REPO" rev-parse --verify --quiet "refs/remotes/$REMOTE/$BASE^{commit}") || { echo "error: $REMOTE/$BASE is not resolvable after fetch" >&2; exit 1; }
[ "$FETCHED" = "$TRACKING" ] || { echo "error: $REMOTE/$BASE ($TRACKING) does not match fetched $BASE ($FETCHED)" >&2; exit 1; }
git -C "$MAIN_REPO" worktree add --no-track -b "$BRANCH" "$WT" "$REMOTE/$BASE"
```

- **Keep the order fetch → compare → create.** Comparing with `FETCH_HEAD`
  prevents creating the worktree from a stale remote-tracking ref when the fetch
  refspec does not update `$REMOTE/$BASE` (a non-standard
  `remote.<name>.fetch`).
- `--no-track`: do not set an upstream on the new branch (as before; `/i-pr`
  sets the upstream with `git push -u [git_remote] HEAD`). With `$REMOTE/$BASE`
  as the upstream, a plain `git push` could go to the default branch.
- Do not update the local `$BASE` (the main checkout may be in use). Leave
  following the remote to `git pull` in `/issue-close` or to the maintainer.
- **If the block exits non-zero (fetch failure, `$REMOTE/$BASE` unresolved or
  mismatched, worktree creation failure), ABORT**: do not retry or continue from
  a stale base such as the local `$BASE`, and do not run the later steps. Write
  the failed command, its exit code, and stderr into the verdict evidence, print
  it to stdout, and end. It stops before the worktree is created, so no
  half-made branch / worktree is left, and rerunning after fixing the cause is
  safe.

On success, get the base SHA and the number of unpushed commits on the local
`$BASE` for the completion report:

```bash
BASE_SHA=$(git -C "$MAIN_REPO" rev-parse --short "$REMOTE/$BASE")
LOCAL_AHEAD=$(git -C "$MAIN_REPO" rev-list --count "$REMOTE/$BASE..refs/heads/$BASE" 2>/dev/null || echo 0)
```

If `LOCAL_AHEAD` is not 0, the unpushed commits on the local `$BASE` are **not
included** in the base (the PR base is the remote side). Do not stop; note it in
the completion report of Step 5.

### Step 2.5: Worktree-local setup

Set up the Node and kaji dependencies inside the target worktree:

```bash
cd "$WT" && make setup
```

Create `node_modules`, `tools/kaji/.venv`, and `.tools` per worktree, and do not
symlink them to main or to another worktree. This lets baseline and `make check`
run offline.

### Step 2.6: Create the config overlay (`.kaji/config.local.toml`) symlink

`.kaji/config.local.toml` is gitignored, so `git worktree add` does not copy it
into the worktree. In a worktree without the overlay, the `kaji` CLI works only
from `.kaji/config.toml`, and the machine-specific settings overridden on main
(`[execution]` and so on) do not apply to runs under the worktree.

Only when main has an overlay, share it into the worktree's `.kaji/` with a
symlink:

```bash
if [ -f "$MAIN_REPO/.kaji/config.local.toml" ]; then
  ln -sf "$MAIN_REPO/.kaji/config.local.toml" "$WT/.kaji/config.local.toml"
fi
```

`-f` allows re-creation (it overwrites an existing symlink). The path is in
`.gitignore`, so it does not appear in the worktree's git status. If main has no
overlay, nothing happens.

### Step 3: Check the worktree

```bash
git worktree list
```

Confirm that the worktree was created correctly.

### Step 4: Add metadata to the Issue body

Add the worktree information to the top of the Issue body. A deterministic path
inside kaji composes the body, so the agent only passes three single-token
arguments (it does not build a multi-line body itself):

```bash
WT_BASENAME=$(basename "$WT")
./scripts/kaji issue prepend-note [issue_id] --worktree "$WT_BASENAME" --branch "$BRANCH" --commit
```

`./scripts/kaji issue prepend-note` gets the current Issue body, guarantees
**exactly one blank line** between the `> [!NOTE]` metadata block and the body,
and updates it. The blank line is fixed as a string literal on the kaji side,
not by the agent, so the blockquote and the body heading never stick together
whatever the model. `--commit` is silently ignored by the github provider (it is
kept for CLI compatibility).

### Step 5: Setup completion report

Only when the worktree setup succeeded, post a comment on the Issue in the
following format and report the same content on stdout (fill in the values of
`$PREFIX` / `$BRANCH` / `$WT` / `$REMOTE` / `$BASE` / `$BASE_SHA` /
`$LOCAL_AHEAD`). This comment is posted only on PASS, so always add
`--verdict-step start --verdict-status PASS` (the verdict marker on line 1 is
added by `./scripts/kaji issue comment`;
[shared-skill-rules.md § Verdict markers](../../../docs/dev/shared-skill-rules.md#verdict-markers)).
On ABORT, do not post a comment; print the verdict to stdout and end. The
heredoc is quoted, so `$...` is not expanded. Replace them with the values
before posting.

```bash
./scripts/kaji issue comment [issue_id] --commit \
  --verdict-step start --verdict-status PASS \
  --body-file - <<'EOF'
## Worktree setup complete

| Item | Value |
|------|-------|
| Issue | [issue_ref] |
| Branch | $BRANCH |
| Directory | ../$(basename "$WT") |
| Base | $REMOTE/$BASE ($BASE_SHA) |
| Dependency state | worktree-local setup done |
| Config overlay | symlink created / not needed (none on main) |
| Metadata | added to the Issue body |

(Add only when `LOCAL_AHEAD` is not 0)
> Note: the local `$BASE` has $LOCAL_AHEAD commits not pushed to `$REMOTE/$BASE`.
> They are not included in the worktree base.

### Next steps

Run every later command for this task inside the following directory:

cd ../$(basename "$WT")

### Cleanup (after the work is done)

When the work is done, run `/issue-close [issue_id]`.

(At the end, add the same verdict block as the one returned in "Verdict output" below, enclosed in `---VERDICT---` / `---END_VERDICT---`)
EOF
```

## Verdict output

After it finishes, output the verdict in the following format:

```
---VERDICT---
status: PASS
reason: |
  Worktree setup succeeded
evidence: |
  Created the worktree from $REMOTE/$BASE ($BASE_SHA) after the fetch; worktree-local dependency setup done
suggestion: |
---END_VERDICT---
```

**Important**: output the verdict **to stdout as is**. Apart from the Issue
comment and the Issue body update, leave the final verdict block on stdout.

### Choosing the status

| status | Condition                                                                                                                                                                                                                   |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PASS   | Worktree setup succeeded                                                                                                                                                                                                    |
| ABORT  | Setup failed (non-zero exit of the `# kaji-issue-start-worktree` block in Step 2: including a `git fetch` failure, `$REMOTE/$BASE` unresolved or not matching FETCH_HEAD) / a second argument (the old `prefix`) was passed |
