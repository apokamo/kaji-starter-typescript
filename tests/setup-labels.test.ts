import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { expect, test } from "vitest";

import {
  LABEL_SETUP_SCRIPT,
  labelCreateArguments,
  WORKFLOW_LABELS,
} from "../scripts/setup-labels.ts";
import { verifyLabelSetupContract } from "../scripts/verify-static.ts";

const LABEL_NAMES = WORKFLOW_LABELS.map((label) => label.name);
const SCRIPT = { path: LABEL_SETUP_SCRIPT, labels: LABEL_NAMES };
const SKILL = `# Issue Create

## type → label mapping

> **Reference**: \`scripts/setup-labels.ts\` (GitHub labels)

| type | Label | Use |
| ---- | ------ | ---- |
${LABEL_NAMES.map((name) => `| \`${name.slice(5)}\` | \`${name}\` | x |`).join("\n")}

## Steps
`;

test(
  "creates exactly the eight issue-create type labels with --force",
  { tags: ["small"] },
  () => {
    expect(LABEL_NAMES).toEqual([
      "type:feature",
      "type:bug",
      "type:refactor",
      "type:docs",
      "type:test",
      "type:chore",
      "type:perf",
      "type:security",
    ]);
    const commands = labelCreateArguments("owner/repo");
    expect(commands).toHaveLength(8);
    for (const command of commands) {
      expect(command.slice(0, 2)).toEqual(["label", "create"]);
      expect(command).toContain("--force");
      expect(command[command.indexOf("--repo") + 1]).toBe("owner/repo");
    }
    expect(() => labelCreateArguments("not a repo")).toThrow(/owner/);
  },
);

test(
  "accepts the shipped issue-create mapping and label setup script",
  { tags: ["medium"] },
  () => {
    expect(() =>
      verifyLabelSetupContract(
        readFileSync(".claude/skills/issue-create/SKILL.md", "utf8"),
        existsSync,
        SCRIPT,
      ),
    ).not.toThrow();
  },
);

test(
  "rejects a missing label setup script referenced by issue-create",
  { tags: ["small"] },
  () => {
    expect(() =>
      verifyLabelSetupContract(SKILL, () => true, SCRIPT),
    ).not.toThrow();
    expect(() => verifyLabelSetupContract(SKILL, () => false, SCRIPT)).toThrow(
      /missing: scripts\/setup-labels\.ts/,
    );
    expect(() =>
      verifyLabelSetupContract(
        SKILL.replace(/^> \*\*Reference\*\*.*$/m, ""),
        () => true,
        SCRIPT,
      ),
    ).toThrow(/does not reference/);
    expect(() =>
      verifyLabelSetupContract(
        SKILL.replace("`scripts/setup-labels.ts`", "`scripts/set-agent.ts`"),
        () => true,
        SCRIPT,
      ),
    ).toThrow(/references scripts\/set-agent\.ts/);
  },
);

test(
  "rejects a label set that changed on only one side",
  { tags: ["small"] },
  () => {
    const extraRow = SKILL.replace(
      "\n\n## Steps",
      "\n| `ci` | `type:ci` | x |\n\n## Steps",
    );
    expect(() =>
      verifyLabelSetupContract(extraRow, () => true, SCRIPT),
    ).toThrow(/differ/);
    const untypedRow = SKILL.replace(
      "\n\n## Steps",
      "\n| `other` | `bug` | x |\n\n## Steps",
    );
    expect(() =>
      verifyLabelSetupContract(untypedRow, () => true, SCRIPT),
    ).toThrow(/mapping=bug,/);
    for (const plainRow of [
      "| `other` | type:ci | x |",
      "| other | `type:ci` | x |",
      "| `other` |",
    ]) {
      expect(() =>
        verifyLabelSetupContract(
          SKILL.replace("\n\n## Steps", `\n${plainRow}\n\n## Steps`),
          () => true,
          SCRIPT,
        ),
      ).toThrow(/Unparseable issue-create mapping row/);
    }
    expect(() =>
      verifyLabelSetupContract(SKILL, () => true, {
        ...SCRIPT,
        labels: [...LABEL_NAMES, "type:ci"],
      }),
    ).toThrow(/differ/);
    expect(() =>
      verifyLabelSetupContract(SKILL, () => true, {
        ...SCRIPT,
        labels: LABEL_NAMES.slice(1),
      }),
    ).toThrow(/differ/);
  },
);

function stubGh(options: { authenticated: boolean }): {
  capture: string;
  environment: NodeJS.ProcessEnv;
} {
  const directory = mkdtempSync(path.join(tmpdir(), "setup-labels-"));
  const capture = path.join(directory, "calls.txt");
  const gh = path.join(directory, "gh");
  writeFileSync(
    gh,
    `#!/usr/bin/env bash
set -euo pipefail
printf '%s\\n' "$*" >>"${capture}"
case "$1 $2" in
  "auth status") exit ${options.authenticated ? 0 : 1} ;;
  "repo view") printf 'owner/inferred\\n' ;;
esac
`,
    "utf8",
  );
  chmodSync(gh, 0o755);
  return {
    capture,
    environment: { ...process.env, PATH: `${directory}:${process.env.PATH}` },
  };
}

test(
  "creates labels through gh, infers the repository, and is safe to re-run",
  { tags: ["medium"] },
  () => {
    const stub = stubGh({ authenticated: true });
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const result = spawnSync(
        process.execPath,
        [path.resolve("scripts/setup-labels.ts")],
        { encoding: "utf8", env: stub.environment },
      );
      expect(result.status, result.stderr).toBe(0);
      expect(result.stdout).toContain(
        "creating workflow labels in owner/inferred",
      );
    }
    const creates = readFileSync(stub.capture, "utf8")
      .split("\n")
      .filter((line) => line.startsWith("label create "));
    expect(creates).toHaveLength(16);
    for (const name of LABEL_NAMES) {
      expect(
        creates.filter((line) =>
          line.startsWith(`label create ${name} --repo owner/inferred `),
        ),
      ).toHaveLength(2);
    }
    expect(creates.every((line) => line.endsWith(" --force"))).toBe(true);
  },
);

test(
  "uses an explicit repository and stops before writing when gh is unauthenticated",
  { tags: ["medium"] },
  () => {
    const explicit = stubGh({ authenticated: true });
    const named = spawnSync(
      process.execPath,
      [path.resolve("scripts/setup-labels.ts"), "owner/named"],
      { encoding: "utf8", env: explicit.environment },
    );
    expect(named.status, named.stderr).toBe(0);
    const calls = readFileSync(explicit.capture, "utf8");
    expect(calls).not.toContain("repo view");
    expect(calls).toContain("label create type:feature --repo owner/named ");

    const unauthenticated = stubGh({ authenticated: false });
    const refused = spawnSync(
      process.execPath,
      [path.resolve("scripts/setup-labels.ts")],
      { encoding: "utf8", env: unauthenticated.environment },
    );
    expect(refused.status).toBe(1);
    expect(refused.stderr).toContain("gh auth login");
    expect(readFileSync(unauthenticated.capture, "utf8")).not.toContain(
      "label create",
    );
  },
);
