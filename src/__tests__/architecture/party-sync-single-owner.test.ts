import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const script = readFileSync("scripts/sync-partis.ts", "utf8");
const service = readFileSync("src/services/sync/partis.ts", "utf8");

describe("synchro des partis : une seule implémentation", () => {
  it("le script CLI délègue au service partagé avec Inngest", () => {
    expect(script).toContain('from "../src/services/sync/partis"');
    expect(script).toContain("syncPartis(");
  });

  it("le script ne réimplémente ni la requête Wikidata ni les positions", () => {
    expect(script).not.toMatch(/query\.wikidata\.org|SELECT\s|P1387|POSITION_MAP/);
  });

  it("le service lit les positions via la table vérifiée", () => {
    expect(service).toContain("resolvePartyPosition");
  });

  it("la requête Wikidata rend une ligne par parti, sans plafond", () => {
    expect(service).toMatch(/GROUP BY \?party \?partyLabel\s*`/);
    expect(service).not.toMatch(/LIMIT \d+/);
  });
});
