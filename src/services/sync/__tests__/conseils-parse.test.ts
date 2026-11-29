import { describe, expect, it } from "vitest";
import { parseConseilRows } from "../conseils-parse";

// Shape of elus-conseiller-communautaire-epci.csv (RNE, 2026-11-20), invented people.
const ligne = (o: Record<string, string> = {}): Record<string, string> => ({
  "Code du département": "29",
  "Libellé du département": "Finistère",
  "N° SIREN": "242900314",
  "Libellé de l'EPCI": "Brest Métropole",
  "Code de la commune de rattachement": "29019",
  "Libellé de la commune de rattachement": "Brest",
  "Nom de l'élu": "EXEMPLE",
  "Prénom de l'élu": "Camille",
  "Code sexe": "F",
  "Date de naissance": "1970-01-01",
  "Date de début du mandat": "2026-03-15",
  "Libellé de la fonction": "",
  "Date de début de la fonction": "",
  ...o,
});

describe("conseillers communautaires", () => {
  it("range le conseiller sous le SIREN, avec la commune qui l'a élu", () => {
    const { rows, skipped } = parseConseilRows("COMMUNAUTAIRE", [
      ligne({
        "Libellé de la fonction": "Président du conseil communautaire",
        "Date de début de la fonction": "2026-04-02",
      }),
    ]);
    expect(skipped).toBe(0);
    expect(rows[0]).toMatchObject({
      niveau: "COMMUNAUTAIRE",
      territoryCode: "242900314",
      subdivisionCode: "29019",
      subdivisionLabel: "Brest",
      functionLabel: "Président du conseil communautaire",
    });
    expect(rows[0]!.mandateStart?.toISOString()).toBe("2026-03-15T12:00:00.000Z");
  });

  it("écarte une ligne sans SIREN plutôt que de la deviner", () => {
    expect(parseConseilRows("COMMUNAUTAIRE", [ligne({ "N° SIREN": "" })]).skipped).toBe(1);
  });

  it("distingue la même personne dans deux intercommunalités", () => {
    const { rows, duplicates } = parseConseilRows("COMMUNAUTAIRE", [
      ligne(),
      ligne({ "N° SIREN": "200067254" }),
    ]);
    expect(duplicates).toBe(0);
    expect(new Set(rows.map((r) => r.rowKey)).size).toBe(2);
  });
});
