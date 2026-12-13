import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** Documentation checked by `make verify-docs`. */
export const DOC_ROOTS = [
  "README.md",
  "README.ja.md",
  "AGENTS.md",
  "docs",
  ".claude/skills",
  ".claude/agents",
] as const;

const EXTERNAL_PREFIXES = ["https://", "http://", "mailto:", "tel:", "ftp://"];

// Matches [text](target "title"); the target is the first whitespace-separated token.
const LINK_PATTERN = /\[[^\]]+\]\(([^)]+)\)/g;

// GitHub keeps the UTS #18 Annex C word characters (Alphabetic, Mark,
// Decimal_Number, Connector_Punctuation, Join_Control) plus "-" and " " in a
// heading slug. Same rule as kaji's scripts/check_doc_links.py.
const SLUG_DROPPED = /[^\p{Alphabetic}\p{M}\p{Nd}\p{Pc}\p{Join_Control} -]/gu;

const FENCE_OPEN = /^\s*(`{3,}|~{3,})/;
const ATX_HEADING = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/;
const SETEXT_UNDERLINE = /^ {0,3}(?:=+|-+)[ \t]*$/;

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

function frontMatterEnd(lines: readonly string[]): number {
  if (lines[0]?.trimEnd() !== "---") return 0;
  for (let index = 1; index < lines.length; index++) {
    const line = lines[index]?.trimEnd();
    if (line === "---" || line === "...") return index + 1;
  }
  return 0;
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

function decodeEntities(text: string): string {
  return text.replace(
    /&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi,
    (entity, body: string) => {
      if (body.startsWith("#x") || body.startsWith("#X")) {
        return String.fromCodePoint(Number.parseInt(body.slice(2), 16));
      }
      if (body.startsWith("#")) {
        return String.fromCodePoint(Number.parseInt(body.slice(1), 10));
      }
      return ENTITIES[body.toLowerCase()] ?? entity;
    },
  );
}

/**
 * Approximate the rendered text of an inline heading: code span contents are
 * kept verbatim, links and images keep their text, HTML tags, emphasis
 * markers and backslash escapes are removed, and entities are decoded.
 */
export function renderInlineText(source: string): string {
  const parts: string[] = [];
  let rest = source;
  for (;;) {
    const open = /(?<!\\)(`+)/.exec(rest);
    if (open === null) break;
    const ticks = open[1] ?? "`";
    const afterOpen = open.index + ticks.length;
    const close = rest.indexOf(ticks, afterOpen);
    if (close === -1) break;
    parts.push(renderPlain(rest.slice(0, open.index)));
    const code = rest.slice(afterOpen, close);
    parts.push(
      code.length > 2 && code.startsWith(" ") && code.endsWith(" ")
        ? code.slice(1, -1)
        : code,
    );
    rest = rest.slice(close + ticks.length);
  }
  parts.push(renderPlain(rest));
  return parts.join("");
}

// Backslash-escaped ASCII punctuation is literal text. It is swapped for a
// private-use code point while the inline syntax is removed, so an escaped
// `_`, `*`, `[` or `<` never takes part in emphasis, links or HTML tags.
const ESCAPED_PUNCTUATION = /\\([!-/:-@[-`{-~])/g;
const ESCAPE_BASE = 0xf0000;
const PROTECTED_PUNCTUATION = /[\u{F0000}-\u{F007F}]/gu;

function protectEscapes(text: string): string {
  return text.replace(ESCAPED_PUNCTUATION, (_escape, char: string) =>
    String.fromCodePoint(ESCAPE_BASE + char.charCodeAt(0)),
  );
}

function restoreEscapes(text: string): string {
  return text.replace(PROTECTED_PUNCTUATION, (char) =>
    String.fromCharCode((char.codePointAt(0) ?? ESCAPE_BASE) - ESCAPE_BASE),
  );
}

function renderPlain(text: string): string {
  return restoreEscapes(
    decodeEntities(
      protectEscapes(text)
        .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
        .replace(/<(https?:\/\/[^>]+)>/g, "$1")
        .replace(/<\/?[A-Za-z][A-Za-z0-9-]*(?:\s[^>]*)?\/?>/g, "")
        .replace(/\*+/g, "")
        .replace(/(?<![\p{L}\p{N}])_+|_+(?![\p{L}\p{N}])/gu, ""),
    ),
  );
}

const QUOTE_MARKER = /^ {0,3}> ?/;
const LIST_MARKER = /^( {0,3})([-*+]|\d{1,9}[.)])( *)/;
const THEMATIC_BREAK = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const TABLE_ROW = /^ {0,3}\|/;

// CommonMark HTML blocks: their lines are raw HTML, never Markdown headings.
const HTML_BLOCK_TAGS =
  "address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|nav|noframes|ol|optgroup|option|p|param|search|section|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul";
const HTML_BLOCKS: readonly {
  start: RegExp;
  end: RegExp | "blank";
  interruptsParagraph: boolean;
}[] = [
  {
    start: /^ {0,3}<(?:script|pre|style|textarea)(?:\s|>|$)/i,
    end: /<\/(?:script|pre|style|textarea)>/i,
    interruptsParagraph: true,
  },
  { start: /^ {0,3}<!--/, end: /-->/, interruptsParagraph: true },
  { start: /^ {0,3}<\?/, end: /\?>/, interruptsParagraph: true },
  { start: /^ {0,3}<![A-Za-z]/, end: />/, interruptsParagraph: true },
  { start: /^ {0,3}<!\[CDATA\[/, end: /\]\]>/, interruptsParagraph: true },
  {
    start: new RegExp(`^ {0,3}</?(?:${HTML_BLOCK_TAGS})(?:\\s|/?>|$)`, "i"),
    end: "blank",
    interruptsParagraph: true,
  },
  {
    start:
      /^ {0,3}(?:<[A-Za-z][A-Za-z0-9-]*(?:\s+[A-Za-z_:][\w.:-]*(?:\s*=\s*(?:[^\s"'=<>`]+|'[^']*'|"[^"]*"))?)*\s*\/?>|<\/[A-Za-z][A-Za-z0-9-]*\s*>)\s*$/,
    end: "blank",
    interruptsParagraph: false,
  },
];

interface Container {
  quotes: number;
  lists: number;
}

interface Block {
  container: Container;
  listIndent: number;
}

interface FenceBlock extends Block {
  fence: Fence;
}

interface HtmlBlock extends Block {
  end: RegExp | "blank";
}

interface Paragraph {
  container: Container;
  lines: string[];
}

function leadingSpaces(line: string): number {
  return line.length - line.trimStart().length;
}

function sameContainer(left: Container, right: Container): boolean {
  return left.quotes === right.quotes && left.lists === right.lists;
}

/** Remove up to `limit` block quote markers; returns the rest and the count. */
function stripQuotes(
  line: string,
  limit = Number.POSITIVE_INFINITY,
): { rest: string; quotes: number } {
  let rest = line;
  let quotes = 0;
  while (quotes < limit) {
    const marker = QUOTE_MARKER.exec(rest);
    if (marker === null) break;
    rest = rest.slice(marker[0].length);
    quotes++;
  }
  return { rest, quotes };
}

/**
 * Tracks the block quote and list item containers of each line so that
 * headings, fences and HTML blocks nested inside them are recognised the way
 * GitHub renders them.
 */
class ContainerTracker {
  private quotes = 0;
  private listIndents: number[] = [];

  /** Strip the containers of `line`; returns the inner content and its container. */
  enter(line: string): {
    content: string;
    container: Container;
    newItem: boolean;
  } {
    const { rest, quotes } = stripQuotes(line);
    if (quotes !== this.quotes) {
      this.quotes = quotes;
      this.listIndents = [];
    }
    if (rest.trim() === "") {
      return { content: "", container: this.container(), newItem: false };
    }
    const indent = leadingSpaces(rest);
    while (
      this.listIndents.length > 0 &&
      indent < (this.listIndents.at(-1) ?? 0)
    ) {
      this.listIndents.pop();
    }
    const base = this.listIndents.at(-1) ?? 0;
    let content = rest.slice(base);
    let newItem = false;
    while (!THEMATIC_BREAK.test(content)) {
      const marker = LIST_MARKER.exec(content);
      if (marker === null) break;
      const [, lead = "", bullet = "", spaces = ""] = marker;
      const after = content.slice(marker[0].length);
      if (spaces === "" && after !== "") break;
      const gap = spaces.length >= 5 || after === "" ? 1 : spaces.length;
      const offset = lead.length + bullet.length + gap;
      this.listIndents.push((this.listIndents.at(-1) ?? 0) + offset);
      content = content.slice(offset);
      newItem = true;
    }
    return { content, container: this.container(), newItem };
  }

  private container(): Container {
    return { quotes: this.quotes, lists: this.listIndents.length };
  }

  /** The list content indent of the innermost open list item. */
  listIndent(): number {
    return this.listIndents.at(-1) ?? 0;
  }
}

/**
 * Return the inner content of `line` for a block opened in `block`, or
 * undefined when the line leaves that block's containers.
 */
function blockContent(line: string, block: Block): string | undefined {
  const { rest, quotes } = stripQuotes(line, block.container.quotes);
  if (quotes < block.container.quotes) return undefined;
  if (rest.trim() === "") return "";
  if (leadingSpaces(rest) < block.listIndent) return undefined;
  return rest.slice(block.listIndent);
}

function htmlBlockStart(
  content: string,
  inParagraph: boolean,
): RegExp | "blank" | undefined {
  return HTML_BLOCKS.find(
    (block) =>
      block.start.test(content) && (block.interruptsParagraph || !inParagraph),
  )?.end;
}

/** Return the rendered text of every ATX and setext heading, in order. */
export function headingTexts(content: string): string[] {
  const lines = content.split(/\r?\n/);
  const texts: string[] = [];
  const tracker = new ContainerTracker();
  let fence: FenceBlock | undefined;
  let html: HtmlBlock | undefined;
  let paragraph: Paragraph | undefined;
  for (let index = frontMatterEnd(lines); index < lines.length; index++) {
    const line = lines[index] ?? "";
    if (fence !== undefined) {
      const inner = blockContent(line, fence);
      if (inner !== undefined) {
        if (closesFence(inner, fence.fence)) fence = undefined;
        continue;
      }
      fence = undefined;
    }
    if (html !== undefined) {
      const inner = blockContent(line, html);
      if (inner !== undefined) {
        if (html.end === "blank") {
          if (inner.trim() === "") html = undefined;
        } else if (html.end.test(inner)) {
          html = undefined;
        }
        continue;
      }
      html = undefined;
    }
    const { content: inner, container, newItem } = tracker.enter(line);
    if (newItem) paragraph = undefined;
    if (inner.trim() === "") {
      paragraph = undefined;
      continue;
    }
    const block = { container, listIndent: tracker.listIndent() };
    const opened = fenceOpening(inner);
    if (opened !== undefined) {
      fence = { ...block, fence: opened };
      paragraph = undefined;
      continue;
    }
    const htmlEnd = htmlBlockStart(inner, paragraph !== undefined);
    if (htmlEnd !== undefined) {
      if (htmlEnd === "blank" || !htmlEnd.test(inner)) {
        html = { ...block, end: htmlEnd };
      }
      paragraph = undefined;
      continue;
    }
    const atx = ATX_HEADING.exec(inner);
    if (atx !== null) {
      texts.push(renderInlineText((atx[2] ?? "").trim()));
      paragraph = undefined;
      continue;
    }
    if (
      paragraph !== undefined &&
      sameContainer(paragraph.container, container) &&
      SETEXT_UNDERLINE.test(inner)
    ) {
      texts.push(renderInlineText(paragraph.lines.join(" ").trim()));
      paragraph = undefined;
      continue;
    }
    if (THEMATIC_BREAK.test(inner) || TABLE_ROW.test(inner)) {
      paragraph = undefined;
      continue;
    }
    paragraph =
      paragraph !== undefined && sameContainer(paragraph.container, container)
        ? { container, lines: [...paragraph.lines, inner.trim()] }
        : { container, lines: [inner.trim()] };
  }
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
