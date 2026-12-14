import { describe, it, expect } from "vitest";
import chalk from "chalk";
import { InvalidArgumentError } from "commander";

// Disable ANSI colors so assertions are on plain text.
chalk.level = 0;

import {
  stripHtml,
  parseIntArg,
  parseLimit,
  formatReference,
  formatVerse,
  formatBibles,
  formatBooks,
  formatTags,
  formatGeneratedImage,
  formatCredits,
  renderHuman,
} from "../src/format.js";

describe("stripHtml", () => {
  it("removes tags and superscript verse numbers", () => {
    const html = '<p><sup data-verse="16">16</sup>For God so loved the world</p>';
    expect(stripHtml(html)).toBe("16 For God so loved the world");
  });

  it("decodes common HTML entities", () => {
    expect(stripHtml("Faith &amp; works &#39;together&#39;")).toBe("Faith & works 'together'");
  });

  it("collapses whitespace and trims", () => {
    expect(stripHtml("  hello   \n\n\n  world  ")).toBe("hello\n\nworld");
  });
});

describe("parseIntArg", () => {
  it("parses non-negative integers", () => {
    expect(parseIntArg("42")).toBe(42);
    expect(parseIntArg("0")).toBe(0);
    expect(parseIntArg("  7 ")).toBe(7);
  });

  it("rejects negative numbers", () => {
    // limit/offset/id must be >= 0; reject negatives client-side with a clear error.
    expect(() => parseIntArg("-1")).toThrow(InvalidArgumentError);
  });

  it("rejects decimals and non-numbers", () => {
    expect(() => parseIntArg("1.5")).toThrow(InvalidArgumentError);
    expect(() => parseIntArg("abc")).toThrow(InvalidArgumentError);
    expect(() => parseIntArg("16abc")).toThrow(InvalidArgumentError);
    expect(() => parseIntArg("")).toThrow(InvalidArgumentError);
  });
});

describe("parseLimit", () => {
  it("accepts integers within the 1-100 range", () => {
    expect(parseLimit("1")).toBe(1);
    expect(parseLimit("50")).toBe(50);
    expect(parseLimit("100")).toBe(100);
  });

  it("rejects values outside 1-100", () => {
    expect(() => parseLimit("0")).toThrow(InvalidArgumentError);
    expect(() => parseLimit("101")).toThrow(InvalidArgumentError);
    expect(() => parseLimit("9999")).toThrow(InvalidArgumentError);
  });

  it("rejects negatives and non-integers", () => {
    expect(() => parseLimit("-1")).toThrow(InvalidArgumentError);
    expect(() => parseLimit("abc")).toThrow(InvalidArgumentError);
    expect(() => parseLimit("1.5")).toThrow(InvalidArgumentError);
  });
});

describe("formatReference", () => {
  it("formats a whole chapter", () => {
    expect(formatReference("Genesis", 1)).toBe("Genesis 1");
  });

  it("formats a single verse", () => {
    expect(formatReference("John", 3, 16)).toBe("John 3:16");
  });

  it("formats a verse range", () => {
    expect(formatReference("John", 3, 16, 18)).toBe("John 3:16-18");
  });

  it("collapses a range whose start equals its end", () => {
    expect(formatReference("John", 3, 16, 16)).toBe("John 3:16");
  });

  it("formats a passage that crosses chapters", () => {
    expect(formatReference("Genesis", 8, 20, 17, 9)).toBe("Genesis 8:20-9:17");
  });

  it("formats whole chapters", () => {
    expect(formatReference("Ruth", 1, undefined, undefined, 4)).toBe("Ruth 1-4");
  });

  it("treats an end chapter equal to the start as one chapter", () => {
    expect(formatReference("John", 3, 16, 18, 3)).toBe("John 3:16-18");
  });
});

describe("formatVerse", () => {
  it("renders the reference and stripped content", () => {
    const out = formatVerse({
      verse: {
        book: "John",
        chapter: 3,
        startVerse: 16,
        endVerse: 16,
        bibleId: "esv",
        content: "<sup>16</sup>For God so loved the world",
        isFavorite: true,
      },
    });
    expect(out).toContain("John 3:16");
    expect(out).toContain("For God so loved the world");
    expect(out).toContain("esv");
  });

  it("prints where a cross-chapter passage starts and ends", () => {
    const out = formatVerse({
      verse: {
        book: "Isaiah",
        chapter: 52,
        startChapter: 52,
        endChapter: 53,
        startVerse: 13,
        endVerse: 12,
        content: "<sup>13</sup>See, my servant <sup>53:1</sup>Who has believed",
      },
    });
    expect(out).toContain("Isaiah 52:13-53:12");
  });

  it("falls back to the deprecated chapter field", () => {
    const out = formatVerse({ verse: { book: "John", chapter: 3, startVerse: 16, endVerse: 16 } });
    expect(out).toContain("John 3:16");
  });

  it("handles an empty response", () => {
    expect(formatVerse({})).toContain("No verse");
  });
});

describe("formatCredits", () => {
  it("shows the balance and each model's cost, marking ones the balance can't cover", () => {
    const out = formatCredits({
      balance: 4,
      imageModels: [
        { id: "flux-2-pro", name: "Flux 2 Pro", costCredits: 3 },
        { id: "gpt-image-2", name: "GPT Image 2", costCredits: 12 },
      ],
    });
    expect(out).toContain("Balance: 4 credits");
    expect(out).toMatch(/flux-2-pro\s+Flux 2 Pro\s+3$/m);
    expect(out).toMatch(/gpt-image-2\s+GPT Image 2\s+12\s+\(not enough credits\)/);
  });

  it("says credit, not credits, for a balance of one", () => {
    expect(formatCredits({ balance: 1, imageModels: [] })).toBe("Balance: 1 credit");
  });

  it("shows only the balance when there are no models", () => {
    expect(formatCredits({ balance: 0, imageModels: [] })).toBe("Balance: 0 credits");
  });
});

describe("list formatters", () => {
  it("formats bibles", () => {
    const out = formatBibles({
      bibles: [{ id: "esv", name: "English Standard Version", abbreviation: "esv", source: "api.bible" }],
    });
    expect(out).toContain("esv");
    expect(out).toContain("English Standard Version");
  });

  it("formats books", () => {
    const out = formatBooks({ books: [{ name: "Genesis", code: "GEN", chapters: 50 }] });
    expect(out).toContain("GEN");
    expect(out).toContain("Genesis");
    expect(out).toContain("50");
  });

  it("formats tags", () => {
    const out = formatTags({ tags: [{ id: 1, name: "faith" }, { id: 2, name: "hope" }] });
    expect(out).toContain("#faith");
    expect(out).toContain("#hope");
  });

  it("handles empty lists", () => {
    expect(formatBibles({})).toContain("No Bibles");
    expect(formatBooks({})).toContain("No books");
    expect(formatTags({})).toContain("No tags");
  });
});

describe("renderHuman (generic fallback for complex responses)", () => {
  it("renders nested objects readably and strips HTML from values", () => {
    const out = renderHuman({
      favorites: [{ book: "Genesis", chapter: 1, content: "<sup>1</sup>In the beginning" }],
    });
    expect(out).toContain("favorites");
    expect(out).toContain("Genesis");
    expect(out).toContain("In the beginning");
    expect(out).not.toContain("<sup>"); // HTML stripped
  });

  it("leaves plain strings with stray angle brackets untouched", () => {
    const out = renderHuman({ note: "see <note> below" });
    expect(out).toContain("see <note> below"); // not treated as HTML
  });

  it("marks empty collections", () => {
    expect(renderHuman({ notes: [] })).toContain("(empty)");
  });
});

describe("formatGeneratedImage", () => {
  it("shows the id, credits charged and signed URL", () => {
    const out = formatGeneratedImage({
      image: { id: 7, signedUrl: "https://example.test/7.png" },
      creditsCharged: 2,
    });
    expect(out).toContain("Image ID: 7");
    expect(out).toContain("Credits charged: 2");
    expect(out).toContain("URL: https://example.test/7.png");
  });

  it("explains a missing signed URL and points at images --id", () => {
    const out = formatGeneratedImage({
      image: { id: 7, signedUrl: null, signedUrlError: "storage timeout" },
      creditsCharged: 2,
    });
    expect(out).toContain("not available (storage timeout)");
    expect(out).toContain("hey-bible images --id 7");
  });

  it("handles an empty response", () => {
    expect(formatGeneratedImage({})).toContain("No image");
  });
});
