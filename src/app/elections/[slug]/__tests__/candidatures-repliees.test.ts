import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Code only: a rule named in a comment must not keep this guard green.
const code = readFileSync(join(__dirname, "..", "page.tsx"), "utf8")
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replace(/^\s*\/\/.*$/gm, "");

describe("/elections/[slug] : groupes de candidatures", () => {
  it("garde chaque groupe replié au chargement, tout le contenu restant dans le HTML", () => {
    // Twelve of seventeen regions opened by default made the 2021 regional page 17 667 px long.
    const groupe = code.match(/<details key=\{groupName\}[^>]*>/);
    expect(groupe?.[0]).toBe("<details key={groupName}>");
    expect(code).not.toMatch(/open=\{members\.length/);
  });
});
