import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

/**
 * A surface that sets `bg-popover` must also set `text-popover-foreground`.
 *
 * Without it the text color is inherited from wherever the dropdown is mounted.
 * The search suggestions under /politiques sit inside the navy RubriqueBandeau
 * (`text-white`): names rendered white on a white popover and looked empty,
 * while the muted mandate line and the colored party stayed visible.
 */

const SRC_DIR = join(process.cwd(), "src");

function tsxFiles(dir = SRC_DIR): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...tsxFiles(full));
    else if (entry.name.endsWith(".tsx")) out.push(full);
  }
  return out;
}

describe("popover surfaces set their own text color", () => {
  it("pairs every bg-popover with text-popover-foreground on the same class string", () => {
    const offenders: string[] = [];
    for (const file of tsxFiles()) {
      const lines = readFileSync(file, "utf8").split("\n");
      lines.forEach((line, i) => {
        if (/\bbg-popover\b/.test(line) && !line.includes("text-popover-foreground")) {
          offenders.push(`${relative(process.cwd(), file)}:${i + 1}`);
        }
      });
    }
    expect(offenders).toEqual([]);
  });
});
