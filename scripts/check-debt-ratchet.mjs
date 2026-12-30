// Debt inventories only shrink. A pull request may remove entries from them, never add one, even
// while removing another: the architecture tests check that each list matches the code, this
// script checks that the list did not grow against the target branch.
//
// Usage: node scripts/check-debt-ratchet.mjs <base-ref>   (e.g. origin/main, fetched beforehand)

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const INVENTORIES = [
  "src/__tests__/architecture/page-db-debt.json",
  "src/__tests__/architecture/lib-db-debt.json",
];

/** Entries of `head` that `base` does not have. */
export function addedEntries(base, head) {
  const known = new Set(base);
  return head.filter((entry) => !known.has(entry));
}

function readAtRef(ref, file) {
  try {
    return execFileSync("git", ["show", `${ref}:${file}`], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    return null;
  }
}

function main(baseRef) {
  if (!baseRef) {
    console.error("Usage: node scripts/check-debt-ratchet.mjs <base-ref>");
    process.exit(2);
  }
  let failed = false;
  for (const file of INVENTORIES) {
    const baseText = readAtRef(baseRef, file);
    if (baseText === null) {
      console.log(`${file}: absent de ${baseRef}, première introduction acceptée.`);
      continue;
    }
    const added = addedEntries(JSON.parse(baseText), JSON.parse(readFileSync(file, "utf8")));
    if (added.length > 0) {
      failed = true;
      console.error(
        `::error file=${file}::${file} ne peut que rétrécir. Entrées ajoutées par rapport à ${baseRef} :`
      );
      for (const entry of added) console.error(`  + ${entry}`);
    } else {
      console.log(`${file}: aucune entrée ajoutée.`);
    }
  }
  if (failed) {
    console.error(
      "Déplacer l'accès à la base dans src/lib/data/ (lecture) ou src/services/ (écriture) au lieu d'agrandir la liste."
    );
    process.exit(1);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv[2]);
