import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

/* The page once lost all its outer padding because the stylesheet targeted a class
 * that no element had. This keeps the stylesheet and the markup honest. */
function sources(dir: string): string {
  return readdirSync(dir, { withFileTypes: true })
    .map((d) => (d.isDirectory() ? sources(join(dir, d.name)) : d.name.endsWith(".ts") ? readFileSync(join(dir, d.name), "utf8") : ""))
    .join("\n");
}

describe("stylesheet", () => {
  it("every class it targets is used by the markup", () => {
    const css = readFileSync("src/style.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const selectors = [...css.matchAll(/([^{}]+)\{/g)].map((m) => m[1]).filter((s) => !s.trim().startsWith("@"));
    const targeted = new Set(selectors.flatMap((s) => [...s.matchAll(/\.([a-z][\w-]*)/gi)].map((m) => m[1])));
    const inMarkup = new Set<string>();
    const html = readFileSync("index.html", "utf8");
    for (const m of html.matchAll(/class="([^"]+)"/g)) m[1].split(/\s+/).forEach((c) => inMarkup.add(c));
    // any string in the code may name a class, except the ones used to look up ids
    const code = sources("src").replace(/getElementById\([^)]*\)/g, "");
    for (const m of code.matchAll(/"([^"\n]*)"|'([^'\n]*)'|`([^`]*)`/g)) {
      (m[1] ?? m[2] ?? m[3]).split(/[^\w-]+/).forEach((c) => inMarkup.add(c));
    }
    expect([...targeted].filter((c) => !inMarkup.has(c))).toEqual([]);
  });
});
