import { describe, expect, it } from "vitest";
import { CANDIDATS_BLUESKY } from "@/config/candidats-bluesky";
import { clesSansFiche } from "../../../scripts/audit-candidats-registres";

describe("registre des comptes Bluesky des candidats", () => {
  const entrees = Object.entries(CANDIDATS_BLUESKY);

  it("n'est pas vide", () => {
    expect(entrees.length).toBeGreaterThan(0);
  });

  it.each(entrees)("%s a une clé de fiche, un DID permanent et un identifiant", (slug, compte) => {
    expect(slug).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    // did:plc is 24 characters of lowercase base32; a did:web would follow a domain, which can
    // change hands, so it is not admitted.
    expect(compte.did).toMatch(/^did:plc:[a-z2-7]{24}$/);
    expect(compte.handle).toMatch(/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/);
  });

  it("n'admet un même compte que pour une seule fiche", () => {
    const dids = entrees.map(([, compte]) => compte.did);
    expect(new Set(dids).size).toBe(dids.length);
  });
});

describe("audit des registres de candidats", () => {
  it("nomme les clés sans fiche publiée, dans l'ordre du registre", () => {
    const registre = { "jean-luc-melenchon": {}, "fiche-absente": {}, "marine-tondelier": {} };
    const slugs = new Set(["jean-luc-melenchon", "marine-tondelier"]);
    expect(clesSansFiche(registre, slugs)).toEqual(["fiche-absente"]);
    expect(clesSansFiche(registre, new Set([...slugs, "fiche-absente"]))).toEqual([]);
  });
});
