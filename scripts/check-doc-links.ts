import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { Parser } from "htmlparser2";
import MarkdownIt from "markdown-it";

/** Documentation checked by `make verify-docs`. */
export const DOC_ROOTS = [
  "README.md",
  "README.ja.md",
  "AGENTS.md",
  "docs",
  ".claude/skills",
  ".claude/agents",
  ".kaji/docs",
] as const;

const EXTERNAL_PREFIXES = ["https://", "http://", "mailto:", "tel:", "ftp://"];

// Matches [text](target "title"); the target is the first whitespace-separated token.
const LINK_PATTERN = /\[[^\]]+\]\(([^)]+)\)/g;

// GitHub keeps the UTS #18 Annex C word characters (Alphabetic, Mark,
// Decimal_Number, Connector_Punctuation, Join_Control) plus "-" and " " in a
// heading slug. Same rule as kaji's scripts/check_doc_links.py.
const SLUG_DROPPED = /[^\p{Alphabetic}\p{M}\p{Nd}\p{Pc}\p{Join_Control} -]/gu;

const FENCE_OPEN = /^\s*(`{3,}|~{3,})/;

/**
 * Build the base heading slug the way GitHub does: lower-case the text, drop
 * every character that is not a word character, `-` or the ASCII space, then
 * replace each space with `-`. Runs of hyphens are kept and the ends are not
 * trimmed.
 */
export function githubSlug(text: string): string {
  return text.toLowerCase().replace(SLUG_DROPPED, "").replaceAll(" ", "-");
}

interface Fence {
  char: string;
  length: number;
}

function fenceOpening(line: string): Fence | undefined {
  const marker = FENCE_OPEN.exec(line)?.[1];
  if (marker === undefined) return undefined;
  if (
    marker.startsWith("`") &&
    line.slice(line.indexOf(marker) + marker.length).includes("`")
  ) {
    return undefined;
  }
  return { char: marker.charAt(0), length: marker.length };
}

function closesFence(line: string, fence: Fence): boolean {
  const trimmed = line.trim();
  return (
    trimmed.length >= fence.length &&
    [...trimmed].every((char) => char === fence.char)
  );
}

/** Return the line indexes that are inside explicitly closed fenced code blocks. */
function closedFenceLines(lines: readonly string[]): Set<number> {
  const masked = new Set<number>();
  let fence: Fence | undefined;
  let start = 0;
  for (const [index, line] of lines.entries()) {
    if (fence === undefined) {
      fence = fenceOpening(line);
      start = index;
    } else if (closesFence(line, fence)) {
      for (let masked_index = start; masked_index <= index; masked_index++) {
        masked.add(masked_index);
      }
      fence = undefined;
    }
  }
  return masked;
}

// GitHub renders Markdown with CommonMark plus raw HTML. Same renderer as
// kaji's scripts/check_doc_links.py (markdown-it-py is a port of markdown-it).
const HEADING_RENDERER = new MarkdownIt("commonmark", { html: true });

// GFM tagfilter extension: these tags are escaped and rendered as text.
const TAGFILTER_PATTERN =
  /<(?=\/?(?:title|textarea|style|xmp|iframe|noembed|noframes|script|plaintext)(?=[\s/>]|$))/gi;

const HEADING_TAGS = new Set(["h1", "h2", "h3", "h4", "h5", "h6"]);

/**
 * Replace a leading YAML front matter block with blank lines. GitHub renders
 * front matter as a table, never as a heading. Without a closing `---` /
 * `...` line the block is not front matter.
 */
function blankFrontMatter(content: string): string {
  const lines = content.split("\n");
  if (lines[0]?.trimEnd() !== "---") return content;
  for (let index = 1; index < lines.length; index++) {
    const line = lines[index]?.trimEnd();
    if (line === "---" || line === "...") {
      return "\n".repeat(index + 1) + lines.slice(index + 1).join("\n");
    }
  }
  return content;
}

/**
 * Return the rendered text of every heading element, in document order.
 *
 * The Markdown is rendered to HTML first, so code blocks, inline code,
 * backslash escapes and HTML comments never produce headings, and raw HTML
 * `<h1>`-`<h6>` elements count as headings too. The GFM tagfilter is applied
 * before parsing so that filtered tags (e.g. `<script>`) count as text and
 * their entities are expanded exactly once.
 */
export function headingTexts(content: string): string[] {
  const rendered = HEADING_RENDERER.render(blankFrontMatter(content));
  const texts: string[] = [];
  let current: string[] | undefined;
  const parser = new Parser(
    {
      onopentag(name) {
        if (HEADING_TAGS.has(name) && current === undefined) current = [];
      },
      onclosetag(name, isImplied) {
        // Only explicit end tags close a heading, like Python's HTMLParser.
        if (isImplied || !HEADING_TAGS.has(name) || current === undefined) {
          return;
        }
        texts.push(current.join(""));
        current = undefined;
      },
      ontext(data) {
        current?.push(data);
      },
    },
    { decodeEntities: true },
  );
  parser.write(rendered.replace(TAGFILTER_PATTERN, "&lt;"));
  parser.end();
  return texts;
}

/**
 * Return the heading IDs GitHub assigns to `content`, in document order.
 * Duplicates get `-1`, `-2`, ... like github-slugger.
 */
export function headingAnchors(content: string): string[] {
  const occurrences = new Map<string, number>();
  return headingTexts(content).map((text) => {
    const base = githubSlug(text);
    let slug = base;
    while (occurrences.has(slug)) {
      const count = (occurrences.get(base) ?? 0) + 1;
      occurrences.set(base, count);
      slug = `${base}-${count}`;
    }
    occurrences.set(slug, 0);
    return slug;
  });
}

/** Blank closed fenced code blocks and inline code spans, keeping line numbers. */
export function stripCode(content: string): string {
  const lines = content.split("\n");
  const masked = closedFenceLines(lines);
  return lines
    .map((line, index) =>
      masked.has(index)
        ? ""
        : line.replace(/(`+)(?:(?!\1)[\s\S])*?\1/g, (span) =>
            " ".repeat(span.length),
          ),
    )
    .join("\n");
}

function resolveTarget(candidate: string): string | undefined {
  if (existsSync(candidate)) return candidate;
  return undefined;
}

/**
 * Validate the Markdown links of `filename`. Relative targets must exist, and
 * a `#fragment` on the same file or on another Markdown file must match one of
 * the heading anchors GitHub generates for that file.
 */
export function checkFileLinks(
  filename: string,
  readText: (filename: string) => string = (name) => readFileSync(name, "utf8"),
  anchorCache: Map<string, Set<string>> = new Map(),
): string[] {
  const anchorsOf = (target: string): Set<string> => {
    const cached = anchorCache.get(target);
    if (cached !== undefined) return cached;
    const anchors = new Set(headingAnchors(readText(target)));
    anchorCache.set(target, anchors);
    return anchors;
  };
  const failures: string[] = [];
  const lines = stripCode(readText(filename)).split("\n");
  for (const [index, line] of lines.entries()) {
    for (const match of line.matchAll(LINK_PATTERN)) {
      const target = match[1]?.trim().split(/\s+/, 1)[0] ?? "";
      if (
        target === "" ||
        EXTERNAL_PREFIXES.some((prefix) => target.startsWith(prefix))
      ) {
        continue;
      }
      const location = `${filename}:${index + 1}`;
      const hash = target.indexOf("#");
      const local = hash === -1 ? target : target.slice(0, hash);
      const fragment = hash === -1 ? "" : target.slice(hash + 1);
      if (local.startsWith("?")) continue;
      const resolved =
        local === ""
          ? filename
          : resolveTarget(path.join(path.dirname(filename), local));
      if (resolved === undefined) {
        failures.push(`${location}: broken link ${target}`);
        continue;
      }
      if (
        fragment !== "" &&
        resolved.endsWith(".md") &&
        statSync(resolved).isFile() &&
        !anchorsOf(resolved).has(fragment)
      ) {
        failures.push(
          `${location}: missing anchor '${fragment}' in ${path.normalize(resolved)}`,
        );
      }
    }
  }
  return failures;
}

function collect(current: string, files: string[]): void {
  if (statSync(current).isFile()) {
    if (current.endsWith(".md")) files.push(current);
    return;
  }
  for (const entry of readdirSync(current).sort()) {
    collect(path.join(current, entry), files);
  }
}

/** Check every Markdown file under `roots`; returns the failures and file count. */
export function checkDocLinks(roots: readonly string[] = DOC_ROOTS): {
  failures: string[];
  files: number;
} {
  const files: string[] = [];
  for (const root of roots) {
    if (!existsSync(root)) {
      throw new Error(`Required documentation path is missing: ${root}`);
    }
    collect(root, files);
  }
  const cache = new Map<string, Set<string>>();
  const failures = files.flatMap((filename) =>
    checkFileLinks(filename, undefined, cache),
  );
  return { failures, files: files.length };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { failures, files } = checkDocLinks();
  if (failures.length > 0) throw new Error(failures.join("\n"));
  process.stdout.write(`Documentation links valid (${files} files)\n`);
}
