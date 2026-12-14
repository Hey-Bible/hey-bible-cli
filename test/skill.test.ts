import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const skillDir = join(root, "skills", "hey-bible");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { version: string };

function markdownFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return markdownFiles(path);
    return path.endsWith(".md") ? [path] : [];
  });
}

// Every `npx ... @hey-bible/cli[@version]` invocation in the skill. The lookahead
// keeps sibling packages such as `@hey-bible/client` from matching.
const NPX_CALL = /npx\b[^\n`]*?@hey-bible\/cli(?![\w-])(@[^\s`]*)?/g;

describe("ClawHub skill", () => {
  const files = markdownFiles(skillDir);
  const calls = files.flatMap((file) =>
    [...readFileSync(file, "utf8").matchAll(NPX_CALL)].map((m) => ({
      file: relative(root, file),
      call: m[0],
      version: m[1]?.slice(1),
    })),
  );

  it("invokes the CLI through npx", () => {
    expect(calls.length).toBeGreaterThan(0);
  });

  it("pins every npx call to the version in package.json", () => {
    const mismatched = calls.filter((c) => c.version !== pkg.version);
    expect(mismatched, `expected every call to use @hey-bible/cli@${pkg.version}`).toEqual([]);
  });
});

describe("default translation", () => {
  // The API's default Bible is CSB (defaultBible in hey-bible-app's
  // supabase/functions/_shared/bibles.ts). The docs used to say ESV, which sent
  // agents to the wrong translation.
  const docs = [
    ...markdownFiles(skillDir),
    join(root, "README.md"),
    join(root, "src", "program.ts"),
  ];

  it("is never described as ESV", () => {
    const wrong = docs.filter((file) => /defaults? to ESV/i.test(readFileSync(file, "utf8")));
    expect(wrong.map((file) => relative(root, file))).toEqual([]);
  });

  it("is described as CSB where the search docs name it", () => {
    const skill = readFileSync(join(skillDir, "SKILL.md"), "utf8");
    expect(skill).toMatch(/defaults to CSB/);
  });
});
