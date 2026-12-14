/**
 * Hey Bible CLI program definition.
 *
 * A thin command-line wrapper over the @hey-bible/client SDK. Kept separate
 * from the bin entry point (index.ts) so tests can import `buildProgram`
 * without triggering argv parsing.
 */

import { createRequire } from "node:module";
import { Command, Option } from "commander";
import chalk from "chalk";
import ora from "ora";
import type {
  GenerateImageRequestSizeEnum,
  GenerateImageRequestThemeEnum,
  HeyBibleApi,
} from "@hey-bible/client";
import { createApi } from "./client.js";
import {
  formatBibles,
  formatBooks,
  formatCredits,
  formatGeneratedImage,
  formatTags,
  formatVerse,
  parseIntArg,
  parseLimit,
  printResult,
} from "./format.js";

const require = createRequire(import.meta.url);
const pkg = require("../package.json") as { version: string };

/**
 * Shared execution path: resolve the client from global options, run the
 * fetcher, and print the result. Errors go to stderr and set a non-zero exit
 * code (without killing the process, so the CLI stays testable).
 */
async function run<T>(
  command: Command,
  fetcher: (api: HeyBibleApi) => Promise<T>,
  formatter?: (data: T) => string,
): Promise<void> {
  const opts = command.optsWithGlobals();
  const spinner =
    process.stderr.isTTY && !opts.json
      ? ora({ text: "Talking to Hey Bible…", stream: process.stderr }).start()
      : null;
  try {
    const api = createApi({ apiKey: opts.apiKey, apiUrl: opts.apiUrl });
    const data = await fetcher(api);
    spinner?.stop();
    printResult(data, Boolean(opts.json), formatter as ((d: unknown) => string) | undefined);
  } catch (err) {
    spinner?.stop();
    console.error(chalk.red(`Error: ${await describeError(err)}`));
    process.exitCode = 1;
  }
}

/**
 * The SDK rejects a non-2xx response with a ResponseError whose message is only
 * "Response returned an error code". The API's JSON body says what was wrong
 * (e.g. a passage over five chapters), so show that, with the status.
 */
async function describeError(err: unknown): Promise<string> {
  const fallback = err instanceof Error ? err.message : String(err);
  const response = (err as { response?: Response } | null)?.response;
  if (!response || typeof response.status !== "number" || response.bodyUsed) return fallback;
  try {
    const body = (await response.json()) as { error?: unknown; message?: unknown };
    const text = body.error ?? body.message;
    if (typeof text === "string" && text) return `${text} (${response.status})`;
  } catch {
    // No readable body; the SDK's message is all there is.
  }
  return fallback;
}

/** Picture styles accepted by `POST /images` (mirrors GenerateImageRequestThemeEnum). */
const IMAGE_THEMES = [
  "hey_bible",
  "animals",
  "celestial",
  "custom",
  "fantasy",
  "flowers",
  "landscape",
  "literal",
  "medieval",
  "minimalist",
  "stained_glass",
  "watercolor",
] as const satisfies readonly GenerateImageRequestThemeEnum[];

/** Image shapes accepted by `POST /images` (mirrors GenerateImageRequestSizeEnum). */
const IMAGE_SIZES = ["portrait", "square", "landscape"] as const satisfies readonly GenerateImageRequestSizeEnum[];

/**
 * The SDK rejects non-2xx responses with a ResponseError carrying the raw
 * `response`. A 402 from `POST /images` means the account is out of credits;
 * turn that into an actionable message instead of the SDK's generic one.
 */
async function explainImageFailure(err: unknown): Promise<never> {
  const response = (err as { response?: Response } | null)?.response;
  if (response?.status === 402) {
    let detail = "";
    try {
      const body = (await response.json()) as { error?: unknown; message?: unknown };
      const text = body.error ?? body.message;
      if (typeof text === "string" && text) detail = ` ${text}`;
    } catch {
      // No readable body; the status alone is enough.
    }
    throw new Error(
      `The Hey Bible account is out of credits, so no image was made (402).${detail} ` +
        "Add credits in the Hey Bible app, then try again. `hey-bible credits` shows the balance and each model's cost.",
    );
  }
  throw err;
}

export function buildProgram(): Command {
  const program = new Command();

  program
    .name("hey-bible")
    .description(
      "Hey Bible CLI — the one-stop gateway for giving your terminal and AI agents access to the Bible.",
    )
    .version(pkg.version, "-v, --version")
    .option("--api-key <key>", "Hey Bible API key (or set HEY_BIBLE_API_KEY)")
    .option("--api-url <url>", "Override the API base URL (or set HEY_BIBLE_API_URL)")
    .option("--json", "Output raw JSON (recommended for scripts and AI agents)")
    .showHelpAfterError()
    // Throw a CommanderError instead of calling process.exit() directly, so the
    // entry point owns the exit code and tests can assert on parse failures.
    .exitOverride();

  program
    .command("bibles")
    .description("List available Bible translations")
    .action((_opts, command: Command) => run(command, (api) => api.biblesGet(), formatBibles));

  program
    .command("books")
    .description("List the 66 books of the Bible with codes and chapter counts")
    .action((_opts, command: Command) => run(command, (api) => api.booksGet(), formatBooks));

  program
    .command("search")
    .description("Look up verses by book and chapter (saves the lookup to your account)")
    .argument("<book>", 'Book name (e.g. "John", "Genesis", "1 Corinthians")')
    .argument("<chapter>", "Chapter number (where the passage starts)", parseIntArg)
    .option("-s, --start-verse <n>", "Starting verse number", parseIntArg)
    .option("-e, --end-verse <n>", "Ending verse number (in --end-chapter, if set)", parseIntArg)
    .option(
      "--end-chapter <n>",
      "Chapter the passage ends in, for a passage that crosses chapters (at most five chapters)",
      parseIntArg,
    )
    .option("-b, --bible-id <id>", "Bible translation ID (defaults to CSB; see `bibles`)")
    .addHelpText(
      "after",
      "\nExamples:\n" +
        "  hey-bible search John 3 -s 16 -e 18                    John 3:16-18\n" +
        "  hey-bible search Genesis 8 -s 20 --end-chapter 9 -e 17  Genesis 8:20-9:17\n" +
        "  hey-bible search Ruth 1 --end-chapter 4                 the whole book of Ruth",
    )
    .action((book: string, chapter: number, options, command: Command) => {
      if (options.endChapter != null && options.endChapter < chapter) {
        command.error(`error: --end-chapter (${options.endChapter}) must not be before chapter ${chapter}`);
      }
      return run(
        command,
        (api) =>
          api.searchGet({
            book,
            startChapter: chapter,
            endChapter: options.endChapter,
            startVerse: options.startVerse,
            endVerse: options.endVerse,
            bibleId: options.bibleId,
          }),
        formatVerse,
      );
    });

  program
    .command("verses")
    .description("List the verses saved to your account, most recent first (every search saves one)")
    .option("-i, --id <n>", "Specific saved verse ID, returned with its notes and images", parseIntArg)
    .option("-l, --limit <n>", "Number to return (1-100)", parseLimit)
    .option("-o, --offset <n>", "Number to skip for pagination", parseIntArg)
    .action((options, command: Command) =>
      run(command, (api) =>
        api.versesGet({ id: options.id, limit: options.limit, offset: options.offset }),
      ),
    );

  program
    .command("credits")
    .description("Show your credit balance and what an image costs with each model (free)")
    .action((_opts, command: Command) => run(command, (api) => api.creditsGet(), formatCredits));

  program
    .command("favorites")
    .description("List your favorited verses with notes, images, conversations, and tags")
    .option("-t, --tag <tag>", "Filter favorites by tag name")
    .option("-l, --limit <n>", "Number to return (1-100)", parseLimit)
    .option("-o, --offset <n>", "Number to skip for pagination", parseIntArg)
    .action((options, command: Command) =>
      run(command, (api) =>
        api.favoritesGet({ tag: options.tag, limit: options.limit, offset: options.offset }),
      ),
    );

  program
    .command("notes")
    .description("List your verse notes")
    .option("-i, --id <n>", "Specific note ID to retrieve", parseIntArg)
    .option("-l, --limit <n>", "Number to return (1-100)", parseLimit)
    .option("-o, --offset <n>", "Number to skip for pagination", parseIntArg)
    .action((options, command: Command) =>
      run(command, (api) =>
        api.notesGet({ id: options.id, limit: options.limit, offset: options.offset }),
      ),
    );

  program
    .command("images")
    .description("List your AI-generated verse images (use --id for a signed URL)")
    .option("-i, --id <n>", "Specific image ID to retrieve (returns a 24h signed URL)", parseIntArg)
    .option("-l, --limit <n>", "Number to return (1-100)", parseLimit)
    .option("-o, --offset <n>", "Number to skip for pagination", parseIntArg)
    .action((options, command: Command) =>
      run(command, (api) =>
        api.imagesGet({ id: options.id, limit: options.limit, offset: options.offset }),
      ),
    );

  program
    .command("generate-image")
    .description(
      "Draw an AI picture for a verse and save it to your account. SPENDS CREDITS (the cost depends on the model)",
    )
    .argument("<book>", 'Book name (e.g. "Isaiah", "1 Corinthians")')
    .argument("<chapter>", "Chapter number", parseIntArg)
    .option("-s, --start-verse <n>", "First verse of the passage", parseIntArg)
    .option("-e, --end-verse <n>", "Last verse of the passage (defaults to --start-verse)", parseIntArg)
    .option("-b, --bible-id <id>", "Bible translation ID (see `bibles`)")
    .addOption(
      new Option("--theme <theme>", "Picture style (custom draws --theme-content)").choices(IMAGE_THEMES),
    )
    .option("--theme-content <text>", "What to draw; required with --theme custom")
    .addOption(
      new Option("--size <size>", "Image shape: portrait 9:16, square 1:1, landscape 16:9").choices(
        IMAGE_SIZES,
      ),
    )
    .option("--model <id>", "Image model ID (models cost different numbers of credits)")
    .option("--quote <text>", "Text printed on the picture (defaults to the verse text)")
    .option("--source <text>", "Citation printed under the quote (defaults to the verse reference)")
    .option("--copyright <text>", "Copyright line (ignored when the translation has its own)")
    .addHelpText(
      "after",
      "\nThis command spends your Hey Bible account's credits each time it runs. If drawing\n" +
        "fails after the credits are taken, they are refunded. Prints the new image ID,\n" +
        "the credits charged and a signed URL that works for 24 hours. Run `hey-bible credits`\n" +
        "first to see the balance and what each --model costs.",
    )
    .action((book: string, chapter: number, options, command: Command) => {
      // Catch this before the request: the API would reject it, and nothing
      // that spends credits should go out with a known-bad payload.
      if (options.theme === "custom" && !options.themeContent) {
        command.error("error: --theme custom requires --theme-content <text>");
      }
      return run(
        command,
        (api) =>
          api
            .imagesPost({
              generateImageRequest: {
                book,
                chapter,
                startVerse: options.startVerse,
                endVerse: options.endVerse,
                bibleId: options.bibleId,
                theme: options.theme,
                themeContent: options.themeContent,
                size: options.size,
                model: options.model,
                quote: options.quote,
                source: options.source,
                copyright: options.copyright,
              },
            })
            .catch(explainImageFailure),
        formatGeneratedImage,
      );
    });

  program
    .command("chats")
    .description("List your chat conversations with verse context")
    .option("-i, --id <uuid>", "Specific chat ID (UUID) to retrieve with messages")
    .option("-l, --limit <n>", "Number to return (1-100)", parseLimit)
    .option("-o, --offset <n>", "Number to skip for pagination", parseIntArg)
    .action((options, command: Command) =>
      run(command, (api) =>
        api.chatsGet({ id: options.id, limit: options.limit, offset: options.offset }),
      ),
    );

  program
    .command("tags")
    .description("List the tags you use to organize favorites")
    .action((_opts, command: Command) => run(command, (api) => api.tagsGet(), formatTags));

  return program;
}
