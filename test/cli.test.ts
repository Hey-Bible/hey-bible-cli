import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import chalk from "chalk";

chalk.level = 0;

// Hoisted shared state so the mock factory can safely reference it.
const h = vi.hoisted(() => {
  const calls: Record<string, unknown> = {};
  const fixtures = {
    bibles: { bibles: [{ id: "esv", name: "English Standard Version", abbreviation: "esv", source: "api.bible" }] },
    books: { books: [{ name: "Genesis", code: "GEN", chapters: 50 }] },
    search: {
      verse: { book: "John", chapter: 3, startVerse: 16, endVerse: 18, bibleId: "esv", content: "<sup>16</sup>For God so loved the world" },
    },
    tags: { tags: [{ id: 1, name: "faith" }] },
    favorites: { favorites: [] },
    notes: { notes: [] },
    images: { images: [] },
    chats: { chats: [] },
    generatedImage: {
      image: { id: 99, verseId: 5, signedUrl: "https://example.test/img/99.png", size: "square" },
      creditsCharged: 3,
    },
    credits: {
      balance: 5,
      imageModels: [
        { id: "flux-2-pro", name: "Flux 2 Pro", costCredits: 3 },
        { id: "gpt-image-2", name: "GPT Image 2", costCredits: 12 },
      ],
    },
    verses: { verses: [], count: 0, offset: 0, limit: 10 },
  };
  const failures: { imagesPost?: unknown; searchGet?: unknown } = {};
  return { calls, fixtures, failures };
});

vi.mock("@hey-bible/client", () => {
  return {
    Configuration: class {
      constructor(public params: Record<string, unknown>) {}
    },
    HeyBibleApi: class {
      constructor(public config: unknown) {}
      async biblesGet() {
        h.calls.biblesGet = true;
        return h.fixtures.bibles;
      }
      async booksGet() {
        h.calls.booksGet = true;
        return h.fixtures.books;
      }
      async searchGet(req: unknown) {
        h.calls.searchGet = req;
        if (h.failures.searchGet) throw h.failures.searchGet;
        return h.fixtures.search;
      }
      async versesGet(req: unknown) {
        h.calls.versesGet = req;
        return h.fixtures.verses;
      }
      async creditsGet() {
        h.calls.creditsGet = true;
        return h.fixtures.credits;
      }
      async favoritesGet(req: unknown) {
        h.calls.favoritesGet = req;
        return h.fixtures.favorites;
      }
      async notesGet(req: unknown) {
        h.calls.notesGet = req;
        return h.fixtures.notes;
      }
      async imagesGet(req: unknown) {
        h.calls.imagesGet = req;
        return h.fixtures.images;
      }
      async imagesPost(req: unknown) {
        h.calls.imagesPost = req;
        if (h.failures.imagesPost) throw h.failures.imagesPost;
        return h.fixtures.generatedImage;
      }
      async chatsGet(req: unknown) {
        h.calls.chatsGet = req;
        return h.fixtures.chats;
      }
      async tagsGet() {
        h.calls.tagsGet = true;
        return h.fixtures.tags;
      }
    },
  };
});

// Imported after the mock is declared (vi.mock is hoisted above imports anyway).
import { buildProgram } from "../src/program.js";

let out: string[];
let err: string[];

async function cli(...args: string[]): Promise<void> {
  await buildProgram().parseAsync(["node", "hey-bible", ...args]);
}

/** Commander writes parse errors straight to stderr; collect them for assertions. */
function captureStderr() {
  const stderr: string[] = [];
  const spy = vi.spyOn(process.stderr, "write").mockImplementation((chunk: unknown) => {
    stderr.push(String(chunk));
    return true;
  });
  return { stderr, spy };
}

beforeEach(() => {
  out = [];
  err = [];
  vi.spyOn(console, "log").mockImplementation((m?: unknown) => {
    out.push(String(m));
  });
  vi.spyOn(console, "error").mockImplementation((m?: unknown) => {
    err.push(String(m));
  });
  for (const k of Object.keys(h.calls)) delete h.calls[k];
  delete h.failures.imagesPost;
  delete h.failures.searchGet;
  process.env.HEY_BIBLE_API_KEY = "test-key";
  process.exitCode = 0;
});

afterEach(() => {
  vi.restoreAllMocks();
  process.exitCode = 0;
});

describe("hey-bible CLI", () => {
  it("books --json prints the raw API response", async () => {
    await cli("books", "--json");
    expect(h.calls.booksGet).toBe(true);
    expect(JSON.parse(out.join("\n"))).toEqual(h.fixtures.books);
  });

  it("books (human) prints a readable table", async () => {
    await cli("books");
    const text = out.join("\n");
    expect(text).toContain("GEN");
    expect(text).toContain("Genesis");
  });

  it("bibles calls biblesGet", async () => {
    await cli("bibles", "--json");
    expect(h.calls.biblesGet).toBe(true);
  });

  it("tags calls tagsGet", async () => {
    await cli("tags");
    expect(h.calls.tagsGet).toBe(true);
    expect(out.join("\n")).toContain("#faith");
  });

  it("search coerces the chapter to a number and forwards verse options", async () => {
    await cli("search", "John", "3", "--start-verse", "16", "--end-verse", "18", "--bible-id", "esv", "--json");
    expect(h.calls.searchGet).toEqual({
      book: "John",
      startChapter: 3,
      startVerse: 16,
      endVerse: 18,
      bibleId: "esv",
    });
  });

  it("search sends start_chapter, not the deprecated chapter", async () => {
    await cli("search", "John", "3", "--json");
    const req = h.calls.searchGet as Record<string, unknown>;
    expect(req.startChapter).toBe(3);
    expect(req.chapter).toBeUndefined();
    expect(req.endChapter).toBeUndefined();
  });

  it("search --end-chapter asks for a passage that crosses chapters", async () => {
    await cli("search", "Genesis", "8", "-s", "20", "--end-chapter", "9", "-e", "17", "--json");
    expect(h.calls.searchGet).toEqual({
      book: "Genesis",
      startChapter: 8,
      endChapter: 9,
      startVerse: 20,
      endVerse: 17,
    });
  });

  it("search (human) prints a cross-chapter reference", async () => {
    const saved = h.fixtures.search;
    h.fixtures.search = {
      verse: {
        book: "Genesis",
        chapter: 8,
        startChapter: 8,
        endChapter: 9,
        startVerse: 20,
        endVerse: 17,
        bibleId: "web",
        content: "<sup>20</sup>Noah built an altar <sup>9:1</sup>God blessed Noah",
      },
    } as typeof saved;
    try {
      await cli("search", "Genesis", "8", "-s", "20", "--end-chapter", "9", "-e", "17");
    } finally {
      h.fixtures.search = saved;
    }
    expect(out.join("\n")).toContain("Genesis 8:20-9:17");
  });

  it("search refuses an --end-chapter before the chapter without calling the API", async () => {
    const { stderr, spy } = captureStderr();
    await expect(cli("search", "Genesis", "9", "--end-chapter", "8")).rejects.toMatchObject({ exitCode: 1 });
    expect(h.calls.searchGet).toBeUndefined();
    expect(stderr.join("")).toMatch(/--end-chapter \(8\) must not be before chapter 9/);
    spy.mockRestore();
  });

  it("search shows the API's own message for a bad request", async () => {
    h.failures.searchGet = Object.assign(new Error("Response returned an error code"), {
      response: new Response(JSON.stringify({ error: "A passage can span at most 5 chapters" }), {
        status: 400,
      }),
    });
    await cli("search", "Genesis", "1", "--end-chapter", "9");
    expect(process.exitCode).toBe(1);
    expect(err.join("\n")).toContain("A passage can span at most 5 chapters (400)");
  });

  it("search --help names CSB as the default translation", async () => {
    const chunks: string[] = [];
    const spy = vi.spyOn(process.stdout, "write").mockImplementation((chunk: unknown) => {
      chunks.push(String(chunk));
      return true;
    });
    await expect(cli("search", "--help")).rejects.toMatchObject({ code: "commander.helpDisplayed" });
    spy.mockRestore();
    const help = chunks.join("");
    expect(help).toMatch(/defaults to CSB/);
    expect(help).not.toMatch(/ESV/);
    expect(help).toMatch(/--end-chapter/);
  });

  it("credits --json prints the raw balance and prices", async () => {
    await cli("credits", "--json");
    expect(h.calls.creditsGet).toBe(true);
    expect(JSON.parse(out.join("\n"))).toEqual(h.fixtures.credits);
  });

  it("credits (human) shows the balance and each model's cost", async () => {
    await cli("credits");
    const text = out.join("\n");
    expect(text).toContain("Balance: 5 credits");
    expect(text).toMatch(/flux-2-pro\s+Flux 2 Pro\s+3/);
    expect(text).toMatch(/gpt-image-2.*not enough credits/);
  });

  it("verses forwards numeric id/limit/offset", async () => {
    await cli("verses", "--id", "7", "--limit", "5", "--offset", "10", "--json");
    expect(h.calls.versesGet).toEqual({ id: 7, limit: 5, offset: 10 });
  });

  it("verses rejects an out-of-range --limit before calling the API", async () => {
    const { spy } = captureStderr();
    await expect(cli("verses", "--limit", "500")).rejects.toMatchObject({
      code: "commander.invalidArgument",
    });
    expect(h.calls.versesGet).toBeUndefined();
    spy.mockRestore();
  });

  it("search (human) renders the verse", async () => {
    await cli("search", "John", "3");
    const text = out.join("\n");
    expect(text).toContain("John 3");
    expect(text).toContain("For God so loved the world");
  });

  it("favorites forwards tag/limit/offset", async () => {
    await cli("favorites", "--tag", "faith", "--limit", "5", "--offset", "10", "--json");
    expect(h.calls.favoritesGet).toEqual({ tag: "faith", limit: 5, offset: 10 });
  });

  it("notes coerces numeric id/limit/offset", async () => {
    await cli("notes", "--id", "7", "--json");
    expect(h.calls.notesGet).toEqual({ id: 7, limit: undefined, offset: undefined });
  });

  it("images forwards numeric id/limit/offset", async () => {
    await cli("images", "--id", "42", "--limit", "5", "--json");
    expect(h.calls.imagesGet).toEqual({ id: 42, limit: 5, offset: undefined });
  });

  it("chats forwards the UUID id as a string (not coerced)", async () => {
    await cli("chats", "--id", "uuid-1", "--json");
    expect(h.calls.chatsGet).toEqual({ id: "uuid-1", limit: undefined, offset: undefined });
  });

  it("complex commands default to human output, not raw JSON", async () => {
    await cli("favorites");
    const text = out.join("\n");
    expect(h.calls.favoritesGet).toEqual({ tag: undefined, limit: undefined, offset: undefined });
    expect(text).toContain("favorites");
    expect(() => JSON.parse(text)).toThrow();
  });

  it("accepts --api-key as a flag", async () => {
    delete process.env.HEY_BIBLE_API_KEY;
    await cli("books", "--api-key", "flag-key", "--json");
    expect(h.calls.booksGet).toBe(true);
    expect(process.exitCode).toBe(0);
  });

  it("errors clearly when no API key is available", async () => {
    delete process.env.HEY_BIBLE_API_KEY;
    await cli("books");
    expect(h.calls.booksGet).toBeUndefined();
    expect(process.exitCode).toBe(1);
    expect(err.join("\n")).toMatch(/API key/i);
  });

  it("rejects a negative --limit at the CLI layer without calling the API", async () => {
    const stderr: string[] = [];
    const stderrSpy = vi
      .spyOn(process.stderr, "write")
      .mockImplementation((chunk: unknown) => {
        stderr.push(String(chunk));
        return true;
      });

    await expect(cli("favorites", "--limit", "-1")).rejects.toMatchObject({
      code: "commander.invalidArgument",
      exitCode: 1,
    });

    expect(h.calls.favoritesGet).toBeUndefined();
    expect(stderr.join("")).toMatch(/limit/i);
    stderrSpy.mockRestore();
  });

  it("rejects an out-of-range --limit (1-100) before calling the API", async () => {
    const stderr: string[] = [];
    const stderrSpy = vi
      .spyOn(process.stderr, "write")
      .mockImplementation((chunk: unknown) => {
        stderr.push(String(chunk));
        return true;
      });

    await expect(cli("favorites", "--limit", "9999")).rejects.toMatchObject({
      code: "commander.invalidArgument",
      exitCode: 1,
    });

    expect(h.calls.favoritesGet).toBeUndefined();
    expect(stderr.join("")).toMatch(/1 and 100/);
    stderrSpy.mockRestore();
  });

  describe("generate-image", () => {

    it("forwards the passage and image options to imagesPost", async () => {
      await cli(
        "generate-image", "Isaiah", "40",
        "--start-verse", "31", "--end-verse", "31", "--bible-id", "esv",
        "--theme", "watercolor", "--size", "portrait", "--model", "flux-2-pro",
        "--quote", "They shall mount up", "--source", "Isa 40:31", "--copyright", "(c) me",
        "--json",
      );
      expect(h.calls.imagesPost).toEqual({
        generateImageRequest: {
          book: "Isaiah",
          chapter: 40,
          startVerse: 31,
          endVerse: 31,
          bibleId: "esv",
          theme: "watercolor",
          themeContent: undefined,
          size: "portrait",
          model: "flux-2-pro",
          quote: "They shall mount up",
          source: "Isa 40:31",
          copyright: "(c) me",
        },
      });
      expect(JSON.parse(out.join("\n"))).toEqual(h.fixtures.generatedImage);
      expect(process.exitCode).toBe(0);
    });

    it("prints the image id, credits charged and signed URL by default", async () => {
      await cli("generate-image", "John", "3", "-s", "16");
      const text = out.join("\n");
      expect(text).toContain("Image ID: 99");
      expect(text).toContain("Credits charged: 3");
      expect(text).toContain("URL: https://example.test/img/99.png");
    });

    it("passes --theme custom with --theme-content", async () => {
      await cli("generate-image", "Psalms", "23", "--theme", "custom", "--theme-content", "a shepherd at dusk", "--json");
      expect(h.calls.imagesPost).toMatchObject({
        generateImageRequest: { theme: "custom", themeContent: "a shepherd at dusk" },
      });
    });

    it("refuses --theme custom without --theme-content before spending credits", async () => {
      const { stderr, spy } = captureStderr();
      await expect(cli("generate-image", "Psalms", "23", "--theme", "custom")).rejects.toMatchObject({
        exitCode: 1,
      });
      expect(h.calls.imagesPost).toBeUndefined();
      expect(stderr.join("")).toMatch(/--theme-content/);
      spy.mockRestore();
    });

    it("rejects an unknown --size without calling the API", async () => {
      const { stderr, spy } = captureStderr();
      await expect(cli("generate-image", "John", "3", "--size", "huge")).rejects.toMatchObject({
        code: "commander.invalidArgument",
      });
      expect(h.calls.imagesPost).toBeUndefined();
      expect(stderr.join("")).toMatch(/portrait, square, landscape/);
      spy.mockRestore();
    });

    it("rejects an unknown --theme without calling the API", async () => {
      const { spy } = captureStderr();
      await expect(cli("generate-image", "John", "3", "--theme", "neon")).rejects.toMatchObject({
        code: "commander.invalidArgument",
      });
      expect(h.calls.imagesPost).toBeUndefined();
      spy.mockRestore();
    });

    it("explains a 402 as running out of credits", async () => {
      h.failures.imagesPost = Object.assign(new Error("Response returned an error code"), {
        response: new Response(JSON.stringify({ error: "Not enough credits." }), { status: 402 }),
      });
      await cli("generate-image", "John", "3");
      expect(process.exitCode).toBe(1);
      const text = err.join("\n");
      expect(text).toMatch(/out of credits/);
      expect(text).toContain("Not enough credits.");
      expect(text).toContain("hey-bible credits");
    });

    it("passes other API errors through unchanged", async () => {
      h.failures.imagesPost = Object.assign(new Error("Response returned an error code"), {
        response: new Response("{}", { status: 500 }),
      });
      await cli("generate-image", "John", "3");
      expect(process.exitCode).toBe(1);
      expect(err.join("\n")).toContain("Response returned an error code");
    });

    it("says it spends credits in --help", async () => {
      const chunks: string[] = [];
      const spy = vi.spyOn(process.stdout, "write").mockImplementation((chunk: unknown) => {
        chunks.push(String(chunk));
        return true;
      });
      await expect(cli("generate-image", "--help")).rejects.toMatchObject({ code: "commander.helpDisplayed" });
      spy.mockRestore();
      expect(chunks.join("")).toMatch(/SPENDS CREDITS/);
      expect(chunks.join("")).toMatch(/credits each time it runs/);
    });
  });
});
