// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseCirconscriptions } from "@/lib/api/legislatives-circonscriptions";

// Real extract of the ministry's round 1 file: 1st constituency of Ain, 1st of Corse-du-Sud and
// the 1st of the French abroad.
const csv = readFileSync(
  path.join(__dirname, "../__fixtures__/legislatives/circonscriptions-t1.csv"),
  "utf8"
);

describe("parseCirconscriptions", () => {
  const candidats = parseCirconscriptions(csv);

  it("écrit les codes comme les candidatures déjà en base", () => {
    const codes = new Set(candidats.map((c) => c.constituencyCode));
    expect(codes).toEqual(new Set(["01-0101", "2A-2A01", "ZZ-ZZ01"]));
    expect(candidats.find((c) => c.codeDepartement === "01")?.constituencyName).toBe(
      "1ère circonscription (Ain)"
    );
  });

  it("garde le nom tel que publié, accents compris", () => {
    expect(candidats).toContainEqual({
      codeDepartement: "01",
      constituencyCode: "01-0101",
      constituencyName: "1ère circonscription (Ain)",
      noPanneau: 2,
      nom: "MAÎTRE",
      prenom: "Christophe",
      nuance: "RN",
    });
  });

  it("lit tous les candidats d'une ligne, jusqu'à la première colonne vide", () => {
    const ain = candidats.filter((c) => c.constituencyCode === "01-0101");
    expect(ain.map((c) => c.noPanneau)).toEqual(ain.map((_, i) => i + 1));
    expect(ain.length).toBeGreaterThan(3);
  });
});
