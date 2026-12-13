import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { expect, test } from "vitest";

import {
  checkDocLinks,
  checkFileLinks,
  githubSlug,
  headingAnchors,
} from "../scripts/check-doc-links.ts";

test(
  "builds heading anchors with GitHub's slug rule",
  { tags: ["small"] },
  () => {
    expect(githubSlug("Verdict マーカー契約（producer / consumer）")).toBe(
      "verdict-マーカー契約producer--consumer",
    );
    expect(githubSlug("Step 8.5.4: Output format")).toBe(
      "step-854-output-format",
    );
    expect(githubSlug("a‍b‌c")).toBe("a‍b‌c");
    expect(githubSlug("Ⓐ ⓩ 🄰")).toBe("ⓐ-ⓩ-🄰");
    expect(githubSlug("snake_case & more!")).toBe("snake_case--more");
  },
);

test(
  "derives anchors from rendered heading text and numbers duplicates",
  { tags: ["small"] },
  () => {
    const content = [
      "---",
      "title: front matter",
      "---",
      "# Title with `code` and [link](other.md)",
      "## **Bold** _emphasis_ heading ##",
      "```md",
      "# not a heading",
      "```",
      "Setext heading",
      "--------------",
      "## Repeat",
      "## Repeat",
      "## Repeat-1",
      "# Report: #<issue_id>",
    ].join("\n");

    expect(headingAnchors(content)).toEqual([
      "title-with-code-and-link",
      "bold-emphasis-heading",
      "setext-heading",
      "repeat",
      "repeat-1",
      "repeat-1-1",
      "report-issue_id",
    ]);
  },
);

test(
  "reads headings inside containers and skips HTML blocks",
  { tags: ["small"] },
  () => {
    const content = [
      "<!--",
      "# Ghost",
      "-->",
      "",
      "> ## Quoted",
      "",
      "> ```bash",
      "> # comment in a quoted fence",
      "> ```",
      "",
      "- # List heading",
      "",
      "  ```sh",
      "  # comment in a list fence",
      "  ```",
      "",
      "- Setext in item",
      "  ---",
      "",
      "- Not a setext heading",
      "---",
      "",
      "<div>",
      "# Inside an HTML block",
      "</div>",
      "",
      "1. One",
      "   1. Two",
      "      ### Deep heading",
    ].join("\n");

    expect(headingAnchors(content)).toEqual([
      "quoted",
      "list-heading",
      "setext-in-item",
      "deep-heading",
    ]);
  },
);

test(
  "keeps backslash-escaped punctuation in heading text",
  { tags: ["small"] },
  () => {
    expect(
      headingAnchors(
        [
          "# foo\\_bar\\_",
          "# \\*not emphasis\\* \\[x](y) \\<b\\>",
          "# Code `a\\_b` stays",
        ].join("\n"),
      ),
    ).toEqual(["foo_bar_", "not-emphasis-xy-b", "code-a_b-stays"]);
  },
);

test(
  "checks links against headings in comments, quotes and escapes",
  { tags: ["medium"] },
  () => {
    const root = mkdtempSync(path.join(tmpdir(), "doc-links-"));
    try {
      const source = path.join(root, "source.md");
      writeFileSync(
        source,
        [
          "<!--",
          "# Ghost",
          "-->",
          "",
          "> ## Quoted",
          "",
          "# foo\\_bar\\_",
          "",
          "- [comment heading](#ghost)",
          "- [quoted heading](#quoted)",
          "- [escaped heading](#foo_bar_)",
          "- [escape dropped](#foo_bar)",
        ].join("\n"),
      );

      expect(checkFileLinks(source)).toEqual([
        `${source}:9: missing anchor 'ghost' in ${source}`,
        `${source}:12: missing anchor 'foo_bar' in ${source}`,
      ]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  },
);

test(
  "fails on heading anchors GitHub does not generate",
  { tags: ["medium"] },
  () => {
    const root = mkdtempSync(path.join(tmpdir(), "doc-links-"));
    try {
      const target = path.join(root, "target.md");
      const source = path.join(root, "source.md");
      writeFileSync(
        target,
        "# Target\n\n## Verdict マーカー契約（producer / consumer）\n",
      );
      writeFileSync(
        source,
        [
          "# Source",
          "",
          "- [ok same file](#source)",
          "- [ok other file](target.md#verdict-マーカー契約producer--consumer)",
          "- [single hyphen](target.md#verdict-マーカー契約producer-consumer)",
          "- [missing same file](#nowhere)",
          "- [missing file](missing.md#target)",
          "- `[inline code](#ignored)`",
          "",
          "```md",
          "[fenced](#ignored)",
          "```",
        ].join("\n"),
      );

      expect(checkFileLinks(source)).toEqual([
        `${source}:5: missing anchor 'verdict-マーカー契約producer-consumer' in ${target}`,
        `${source}:6: missing anchor 'nowhere' in ${source}`,
        `${source}:7: broken link missing.md#target`,
      ]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  },
);

test(
  "passes every anchor in the starter documentation",
  { tags: ["medium"] },
  () => {
    const { failures, files } = checkDocLinks();
    expect(failures).toEqual([]);
    expect(files).toBeGreaterThan(0);
  },
);

test("requires each documentation root to exist", { tags: ["medium"] }, () => {
  const root = mkdtempSync(path.join(tmpdir(), "doc-roots-"));
  try {
    mkdirSync(path.join(root, "docs"));
    expect(() => checkDocLinks([path.join(root, "missing")])).toThrow(
      /Required documentation path is missing/,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
