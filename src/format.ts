import chalk from "chalk";
import { InvalidArgumentError } from "commander";
import type {
  BiblesGet200Response,
  BooksGet200Response,
  CreditBalance,
  GenerateImageResponse,
  SearchGet200Response,
  TagsGet200Response,
} from "@hey-bible/client";

/**
 * Verse content comes back from the API as HTML (with `<sup>` verse numbers).
 * Strip it down to plain text suitable for a terminal.
 */
export function stripHtml(html: string): string {
  return html
    .replace(/<sup[^>]*>/gi, " ")
    .replace(/<\/sup>/gi, " ")
    .replace(/<\/(p|div|h[1-6])>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#39;|&rsquo;|&lsquo;/g, "'")
    .replace(/&quot;|&ldquo;|&rdquo;/g, '"')
    .replace(/[ \t]+/g, " ")
    .replace(/[ \t]*\n[ \t]*/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Commander coercion for integer options/arguments.
 *
 * Every numeric input this CLI takes (chapter, verse numbers, limit, offset,
 * id) is a non-negative integer, so reject anything else up front with a clear
 * message rather than sending a bad value to the API.
 */
export function parseIntArg(value: string): number {
  if (!/^\d+$/.test(value.trim())) {
    throw new InvalidArgumentError("Expected a non-negative integer.");
  }
  return Number.parseInt(value.trim(), 10);
}

/**
 * Commander coercion for the `--limit` option. The API (and the help text)
 * documents a 1–100 range, so reject out-of-range values client-side with a
 * clear message instead of forwarding them to the API.
 */
export function parseLimit(value: string): number {
  const n = parseIntArg(value);
  if (n < 1 || n > 100) {
    throw new InvalidArgumentError("Expected an integer between 1 and 100.");
  }
  return n;
}

/**
 * Build a human-readable reference like "John 3:16-18" or "Genesis 1". Pass
 * endChapter for a passage that crosses chapters: "Genesis 8:20-9:17", or
 * "Ruth 1-3" for whole chapters.
 */
export function formatReference(
  book?: string,
  chapter?: number,
  startVerse?: number,
  endVerse?: number,
  endChapter?: number,
): string {
  let ref = `${book ?? "?"} ${chapter ?? "?"}`;
  if (endChapter != null && chapter != null && endChapter !== chapter) {
    if (startVerse == null) return `${ref}-${endChapter}`;
    ref += `:${startVerse}-${endChapter}`;
    return endVerse != null ? `${ref}:${endVerse}` : ref;
  }
  if (startVerse != null) {
    ref += `:${startVerse}`;
    if (endVerse != null && endVerse !== startVerse) {
      ref += `-${endVerse}`;
    }
  }
  return ref;
}

export function formatVerse(res: SearchGet200Response): string {
  const v = res.verse;
  if (!v) {
    return chalk.yellow("No verse returned.");
  }
  // start_chapter/end_chapter came with cross-chapter passages; chapter is the
  // deprecated single-chapter field, kept as a fallback.
  const ref = formatReference(
    v.book,
    v.startChapter ?? v.chapter,
    v.startVerse,
    v.endVerse,
    v.endChapter,
  );
  const heading = chalk.bold.cyan(ref) + (v.bibleId ? chalk.dim(`  (${v.bibleId})`) : "");
  const star = v.isFavorite ? chalk.yellow(" ★") : "";
  return `${heading}${star}\n\n${stripHtml(v.content ?? "")}`;
}

export function formatBibles(res: BiblesGet200Response): string {
  const bibles = res.bibles ?? [];
  if (bibles.length === 0) {
    return chalk.yellow("No Bibles found.");
  }
  return bibles
    .map((b) => {
      const id = chalk.bold(b.id ?? "?");
      const abbr = b.abbreviation ? chalk.cyan(b.abbreviation.toUpperCase()) : "";
      const src = b.source ? chalk.dim(`[${b.source}]`) : "";
      return `${id}  ${abbr}  ${b.name ?? ""} ${src}`.trimEnd();
    })
    .join("\n");
}

export function formatBooks(res: BooksGet200Response): string {
  const books = res.books ?? [];
  if (books.length === 0) {
    return chalk.yellow("No books found.");
  }
  return books
    .map((b) => {
      const code = chalk.cyan((b.code ?? "?").padEnd(4));
      const name = (b.name ?? "").padEnd(22);
      const chapters = chalk.dim(`${b.chapters ?? "?"} ch`);
      return `${code} ${name} ${chapters}`;
    })
    .join("\n");
}

/** The credit balance, then each image model's cost, cheapest first (the API's order). */
export function formatCredits(res: CreditBalance): string {
  const balance = res.balance ?? 0;
  const lines = [`${chalk.bold("Balance:")} ${balance} ${balance === 1 ? "credit" : "credits"}`];
  const models = res.imageModels ?? [];
  if (models.length === 0) {
    return lines.join("\n");
  }
  const idWidth = Math.max(...models.map((m) => m.id.length));
  const nameWidth = Math.max(...models.map((m) => m.name.length));
  lines.push("", chalk.bold("Credits per image (use the ID with generate-image --model):"));
  for (const m of models) {
    const affordable = m.costCredits <= balance;
    const cost = `${m.costCredits}`.padStart(3);
    const row = `  ${chalk.cyan(m.id.padEnd(idWidth))}  ${m.name.padEnd(nameWidth)}  ${cost}`;
    lines.push(affordable ? row : chalk.dim(`${row}  (not enough credits)`));
  }
  return lines.join("\n");
}

export function formatTags(res: TagsGet200Response): string {
  const tags = res.tags ?? [];
  if (tags.length === 0) {
    return chalk.yellow("No tags found.");
  }
  return tags.map((t) => `${chalk.bold("#" + (t.name ?? "?"))}`).join("  ");
}

/**
 * Summarize a freshly generated verse image: its id, the credits it cost, and
 * the 24h signed URL (or why there isn't one).
 */
export function formatGeneratedImage(res: GenerateImageResponse): string {
  const image = res.image;
  if (!image) {
    return chalk.yellow("No image returned.");
  }
  const lines = [
    `${chalk.bold("Image ID:")} ${image.id ?? "?"}`,
    `${chalk.bold("Credits charged:")} ${res.creditsCharged ?? "?"}`,
  ];
  if (image.signedUrl) {
    lines.push(`${chalk.bold("URL:")} ${image.signedUrl}`);
    lines.push(chalk.dim("The link works for 24 hours. Use `hey-bible images --id <id>` for a fresh one."));
  } else {
    const reason = image.signedUrlError ? ` (${image.signedUrlError})` : "";
    lines.push(`${chalk.bold("URL:")} ${chalk.yellow(`not available${reason}`)}`);
    lines.push(
      chalk.dim(
        `The image was saved. Fetch it later with \`hey-bible images --id ${image.id ?? "<id>"}\` instead of generating it again.`,
      ),
    );
  }
  return lines.join("\n");
}

/**
 * Recognized HTML tags the API actually emits (verse content uses `<sup>` and
 * `<p>`), plus common inline formatting. Matching a known tag — rather than any
 * `<...>` — avoids mangling plain strings that merely contain angle brackets,
 * e.g. `"see <note> below"`.
 */
const HTML_TAG_RE =
  /<\/?(?:sup|sub|p|div|br|h[1-6]|span|em|strong|b|i|u|a|ul|ol|li|blockquote|q|small|hr)\b[^>]*>/i;

function renderScalar(value: unknown): string {
  if (value === null || value === undefined) return chalk.dim("—");
  if (typeof value === "string") {
    // Strip HTML so verse content (and any other HTML field) reads cleanly,
    // but only when the string actually contains a known HTML tag.
    return HTML_TAG_RE.test(value) ? stripHtml(value) : value;
  }
  return String(value);
}

/**
 * Generic human-readable renderer (YAML-ish) used as the default for the
 * richer, deeply-nested responses (favorites, notes, images, chats) that don't
 * have a bespoke formatter. Keeps every command human-readable by default, with
 * `--json` always available for the raw structure.
 */
export function renderHuman(data: unknown, indent = 0): string {
  const pad = "  ".repeat(indent);
  if (data === null || data === undefined) return `${pad}${chalk.dim("(none)")}`;
  if (Array.isArray(data)) {
    if (data.length === 0) return `${pad}${chalk.dim("(empty)")}`;
    return data
      .map((item) =>
        item !== null && typeof item === "object"
          ? `${pad}${chalk.dim("-")}\n${renderHuman(item, indent + 1)}`
          : `${pad}${chalk.dim("-")} ${renderScalar(item)}`,
      )
      .join("\n");
  }
  if (typeof data === "object") {
    const entries = Object.entries(data as Record<string, unknown>);
    if (entries.length === 0) return `${pad}${chalk.dim("(empty)")}`;
    return entries
      .map(([k, v]) =>
        v !== null && typeof v === "object"
          ? `${pad}${chalk.bold(k)}:\n${renderHuman(v, indent + 1)}`
          : `${pad}${chalk.bold(k)}: ${renderScalar(v)}`,
      )
      .join("\n");
  }
  return `${pad}${renderScalar(data)}`;
}

/**
 * Print an API result. With `json: true`, emit raw pretty JSON (stable for
 * scripting and AI agents). Otherwise use the command's bespoke formatter, or
 * fall back to the generic human renderer so every command is readable.
 */
export function printResult(
  data: unknown,
  json: boolean,
  formatter?: (data: any) => string,
): void {
  if (json) {
    console.log(JSON.stringify(data, null, 2));
    return;
  }
  console.log(formatter ? formatter(data) : renderHuman(data));
}
