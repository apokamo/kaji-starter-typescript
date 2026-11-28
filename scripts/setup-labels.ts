// Create the GitHub labels that the kaji workflows depend on.
//
// GitHub labels live outside Git, so "Use this template" does not copy them.
// Run this once in a fresh repository before creating the first Issue:
//
//   npm run setup-labels                    # infer the repository with gh
//   npm run setup-labels -- <owner>/<repo>  # name the repository explicitly
//
// Existing labels are updated with `--force`, so re-running is safe. Requires an
// authenticated gh CLI.
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

/** Repository path that `issue-create` must reference for label setup. */
export const LABEL_SETUP_SCRIPT = "scripts/setup-labels.ts";

/** Labels that `issue-create` maps Issue types to. Keep in sync with its table. */
export const WORKFLOW_LABELS = [
  { name: "type:feature", color: "0e8a16", description: "新機能" },
  { name: "type:bug", color: "d73a4a", description: "バグ修正" },
  { name: "type:refactor", color: "fbca04", description: "リファクタリング" },
  { name: "type:docs", color: "0075ca", description: "ドキュメント" },
  { name: "type:test", color: "c5def5", description: "テスト追加・改善" },
  { name: "type:chore", color: "ededed", description: "雑務・依存の掃除" },
  { name: "type:perf", color: "a2eeef", description: "パフォーマンス改善" },
  { name: "type:security", color: "b60205", description: "セキュリティ対応" },
] as const;

const REPOSITORY_PATTERN = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

export function labelCreateArguments(repository: string): string[][] {
  if (!REPOSITORY_PATTERN.test(repository)) {
    throw new Error(`Repository must be <owner>/<repo>: ${repository}`);
  }
  return WORKFLOW_LABELS.map((label) => [
    "label",
    "create",
    label.name,
    "--repo",
    repository,
    "--color",
    label.color,
    "--description",
    label.description,
    "--force",
  ]);
}

function main(): void {
  try {
    execFileSync("gh", ["auth", "status"], { stdio: "ignore" });
  } catch {
    process.stderr.write(
      "error: gh not authenticated. Run 'gh auth login' first.\n",
    );
    process.exit(1);
  }
  const repository =
    process.argv[2] ??
    execFileSync(
      "gh",
      ["repo", "view", "--json", "nameWithOwner", "--jq", ".nameWithOwner"],
      { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] },
    ).trim();
  const commands = labelCreateArguments(repository);
  process.stdout.write(`creating workflow labels in ${repository}\n`);
  for (const arguments_ of commands) {
    execFileSync("gh", arguments_, { stdio: "inherit" });
  }
  process.stdout.write("done\n");
}

if (
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main();
}
