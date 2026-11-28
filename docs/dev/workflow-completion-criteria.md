# Workflow completion criteria

The workflow requires committed implementation, permanent tests, updated
documentation, clean offline `make check`, and an independent review tied to the
candidate SHA. Public repository creation, template settings, public Actions,
GitHub-provider dogfood, and release tags remain human-approved post-workflow
checks.

## Verification timing format

The `### ワークフロー完了後の確認項目` subsection may end with a
`#### 確認できる時期` heading, and a follow-up Issue carries the same content
under `## 確認できる時期`. `issue-close` copies the parent's lines into the
follow-up. Write one condition per bullet; multiple bullets must all hold (AND).
A trailing full-width parenthetical `（…）` is a note and is not evaluated. Use
`- 即時` when nothing needs to wait. Keep the Japanese keywords verbatim: watch
tooling parses them.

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
## 確認できる時期

- release: v1.2.0 の後
- close: #123 の close の後（after the monitoring skill is installed）
```
