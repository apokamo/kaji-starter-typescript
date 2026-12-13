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

const RENDERED_HEADINGS: readonly {
  markdown: string;
  anchors: string[];
  wrong?: string;
}[] = [
  { markdown: "# foo_bar_\n", anchors: ["foo_bar_"], wrong: "foo_bar" },
  {
    markdown: "# [Hello][ref]\n\n[ref]: target\n",
    anchors: ["hello"],
    wrong: "helloref",
  },
  {
    markdown: "# Hello <!-- comment --> world\n",
    anchors: ["hello--world"],
    wrong: "hello----comment----world",
  },
  {
    markdown: "# &copy; &eacute; &#x1F600;\n",
    anchors: ["-é-"],
    wrong: "copy-eacute-",
  },
  { markdown: "- > ## Quoted\n", anchors: ["quoted"] },
  {
    markdown: "    ```\n# Real heading\n    ```\n",
    anchors: ["real-heading"],
  },
  {
    markdown: "First\nsecond\n---\n",
    anchors: ["firstsecond"],
    wrong: "first-second",
  },
  { markdown: "> para\nlazy\n> ---\n", anchors: ["paralazy"] },
  {
    markdown: "# a <script>x</script> b\n",
    anchors: ["a-scriptxscript-b"],
    wrong: "a-x-b",
  },
  {
    markdown: "<h2>Raw <em>html</em> &amp; heading</h2>\n\n# After\n",
    anchors: ["raw-html--heading", "after"],
  },
];

test(
  "derives anchors from the rendered Markdown like kaji",
  { tags: ["small"] },
  () => {
    for (const { markdown, anchors } of RENDERED_HEADINGS) {
      expect(headingAnchors(markdown), markdown).toEqual(anchors);
    }
  },
);

test(
  "accepts rendered anchors and rejects approximations of them",
  { tags: ["medium"] },
  () => {
    const root = mkdtempSync(path.join(tmpdir(), "doc-links-"));
    try {
      for (const [index, entry] of RENDERED_HEADINGS.entries()) {
        const source = path.join(root, `case-${index}.md`);
        const body = [entry.markdown, ""];
        for (const anchor of entry.anchors) body.push(`[valid](#${anchor})`);
        if (entry.wrong !== undefined) body.push(`[invalid](#${entry.wrong})`);
        writeFileSync(source, body.join("\n"));
        const lines = body.join("\n").split("\n");

        expect(checkFileLinks(source), entry.markdown).toEqual(
          entry.wrong === undefined
            ? []
            : [
                `${source}:${lines.length}: missing anchor '${entry.wrong}' in ${source}`,
              ],
        );
      }
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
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
