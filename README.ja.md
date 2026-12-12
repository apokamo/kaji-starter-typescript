# kaji TypeScript Starter

kaji workflow、typed lint、Vitest S/M/L
test、coverage を接続した、framework 非依存の Node.js/TypeScript application
starter です。

## 開始手順

1. **Use this template** で repository を作成します。
2. Node 24.18.1 / npm 11.16.0 を選択し、[GitHub CLI](https://cli.github.com/) と
   [jq](https://jqlang.org/) を導入します（workflow の skill が shell の手順で
   `jq` を呼びます。`jq --version` で確認します）。
3. `make setup && make check` を実行します。
4. `package.json` の `starter-app` と `.kaji/config.toml`
   の owner/name をまとめて変更します。
5. 必要なら `npm run set-agent -- codex` を実行します。
6. `gh auth login` の後、`npm run setup-labels`
   を 1 回実行します。GitHub の label は **Use this template**
   で複製されず、`issue-create` はこのコマンドが作る `type:*`
   label を付けて起票します。再実行しても安全です。
7. 必要なら `.kaji/config.toml` の `[output] language`（既定
   `en`）を、agent が Issue コメント・PR 本文・設計書を書く言語（例:
   `ja`）に設定します。

agent への指示は `AGENTS.md` だけに置きます。Claude
Code は v2.1.277 以降（Amazon
Bedrock や telemetry 無効などの一部 session は v2.1.281 以降）で `AGENTS.md`
を読みます。既定の Project
instructions 設定（`claude-md-or-agents-md`）では、作業 folder かその上位に
`CLAUDE.md` があると `AGENTS.md` を読まないため、`CLAUDE.md`
を追加しないでください（または `/config` で `claude-md-and-agents-md`
を選びます）。詳細は kaji の
[Prerequisites](https://github.com/apokamo/kaji/blob/v0.29.0/README.md#prerequisites)
を参照してください。

未変更の `starter-app` でも `npm run dev`、`npm run build`、`npm start`
が動作します。kaji は常に `./scripts/kaji` から起動してください。

[ドキュメント索引](docs/README.md)も参照してください。
