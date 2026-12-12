# Workflow completion criteria

The workflow requires committed implementation, permanent tests, updated
documentation, clean offline `make check`, and an independent review tied to the
candidate SHA. Public repository creation, template settings, public Actions,
GitHub-provider dogfood, and release tags remain human-approved post-workflow
checks.

## Verification timing format

The `### Post-workflow checks` subsection may end with a
`#### When it can be checked` heading, and a follow-up Issue carries the same
content under `## When it can be checked`. Existing Issues that use the Japanese
headings from before the skills were translated
(`### ワークフロー完了後の確認項目` / `#### 確認できる時期`) are still read and
are not rewritten. `issue-close` copies the parent's lines into the follow-up.
Write one condition per bullet; multiple bullets must all hold (AND). A trailing
full-width parenthetical `（…）` is a note and is not evaluated. Use `- 即時`
when nothing needs to wait. Keep the Japanese keywords of the lines verbatim in
every output language: watch tooling parses them.

| Line                          | The time has come when                                               |
| ----------------------------- | -------------------------------------------------------------------- |
| `- 即時`                      | always                                                               |
| `- 日付: YYYY-MM-DD 以降`     | today is on or after the date                                        |
| `- close: #<n> の close の後` | Issue #n is closed                                                   |
| `- release: vX.Y.Z の後`      | GitHub Release vX.Y.Z is published (not a draft; a tag alone is not) |
| `- その他: <自由記述>`        | not machine-decided; a person or an LLM judges from the text         |

- Replace only the parameters (`YYYY-MM-DD`, `#<n>`, `vX.Y.Z`, `<自由記述>`);
  write the rest exactly as shown.
- `release:` can be checked with
  `gh release view vX.Y.Z --json isDraft --jq .isDraft` succeeding and returning
  `false`; a prerelease counts as published.
- With an `その他:` line, the machine check alone never decides that the time
  has come.
- Anything outside the table (for example a `deploy:` condition) must be written
  as `その他:` free text.
- When the parent has no timing, `issue-close` writes an `その他:` line with the
  reason instead of defaulting to `即時`.

```markdown
## When it can be checked

- release: v1.2.0 の後
- close: #123 の close の後（after the monitoring skill is installed）
```

## Follow-up markers

`issue-close` prevents duplicate follow-up Issues with a
`<!-- kaji-follow-up-issue: <issue-id> -->` marker in the parent body and a
`<!-- kaji-follow-up-parent: <parent issue_ref> -->` marker on line 1 of the
follow-up body. A marker is only a line that is the marker and nothing else:
lines that contain the same string as part of a table, inline code, or prose,
lines whose ID is not digits, and lines containing a CR inside the line are not
counted. Only the CR at the end of each line is removed before comparing, so
CRLF bodies are accepted. A referenced follow-up is reused only while it is open
and its title and parent marker match; otherwise `issue-close` returns `ABORT`
without closing the parent.
