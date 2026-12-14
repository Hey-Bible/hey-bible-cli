import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

function markdownFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return markdownFiles(path);
    return path.endsWith(".md") ? [path] : [];
  });
}

// The API's default Bible is CSB (defaultBible in hey-bible-app's
// supabase/functions/_shared/bibles.ts). These docs used to say ESV, which sent
// people and agents to the wrong translation.
describe("default translation", () => {
  const docs = [
    ...markdownFiles(join(root, "skills")),
    join(root, "README.md"),
    join(root, "src", "program.ts"),
  ];

  it("is never described as ESV", () => {
    const wrong = docs.filter((file) => /defaults? to ESV/i.test(readFileSync(file, "utf8")));
    expect(wrong.map((file) => relative(root, file))).toEqual([]);
  });

  it("is named as CSB in the skill, the README and the search help", () => {
    for (const file of ["skills/hey-bible/SKILL.md", "README.md", "src/program.ts"]) {
      expect(readFileSync(join(root, file), "utf8"), file).toMatch(/defaults to CSB/);
    }
  });
});
