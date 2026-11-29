import { describe, it, expect } from "vitest";
import { ELECTIONS } from "../lib/elections-seed";
import { CANDIDACY_PERIOD } from "@/config/senatoriales";

/**
 * The seed is idempotent and its `update` rewrites `round1Date` and
 * `dateConfirmed` unconditionally. A wrong value here is therefore not a
 * first-run display glitch: it is a regression that re-arms on every run,
 * including after a manual correction in the database.
 */
describe("seed élections : sénatoriales 2026", () => {
  const senatoriales = ELECTIONS.find((e) => e.slug === "senatoriales-2026");

  it("existe dans le seed", () => {
    expect(senatoriales).toBeDefined();
  });

  it("porte la date du décret n° 2026-301, le 27 septembre et non le 28", () => {
    expect(senatoriales?.round1Date?.toISOString().slice(0, 10)).toBe("2026-09-27");
  });

  it("ne présente pas la date comme provisoire alors que le décret est publié", () => {
    expect(senatoriales?.dateConfirmed).toBe(true);
  });

  it("porte un tour unique", () => {
    expect(senatoriales?.round2Date).toBeNull();
  });

  it("ouvre le dépôt du 7 au 11 septembre", () => {
    expect(senatoriales?.candidacyOpenDate?.toISOString().slice(0, 10)).toBe("2026-09-07");
    expect(senatoriales?.candidacyDeadline?.toISOString().slice(0, 10)).toBe("2026-09-11");
  });

  it("renseigne les trois champs dont dépendent des sections de la page", () => {
    expect(senatoriales?.description).toBeTruthy();
    expect(senatoriales?.sourceUrl).toBeTruthy();
    expect(senatoriales?.decreeUrl).toContain("legifrance.gouv.fr");
  });

  it("remet en jeu 178 sièges au suffrage indirect", () => {
    expect(senatoriales?.totalSeats).toBe(178);
    expect(senatoriales?.suffrage).toBe("INDIRECT");
  });
});

describe("seed élections : présidentielle 2027", () => {
  const presidentielle = ELECTIONS.find((e) => e.slug === "presidentielle-2027");

  it("porte les dates officielles des deux tours", () => {
    expect(presidentielle?.round1Date?.toISOString().slice(0, 10)).toBe("2027-04-18");
    expect(presidentielle?.round2Date?.toISOString().slice(0, 10)).toBe("2027-05-02");
  });

  it("indique que les dates sont confirmées par le ministère de l'Intérieur", () => {
    expect(presidentielle?.dateConfirmed).toBe(true);
    expect(presidentielle?.sourceUrl).toBe(
      "https://www.elections.interieur.gouv.fr/scrutins/lelection-presidentielle"
    );
  });
});

/**
 * Le hub ne lit pas `candidacyDeadline` pour décider de sa phase : l'heure de l'article 2
 * est locale à la circonscription de dépôt, et aucun instant ne la représente à l'échelle
 * nationale. Ce que doit stocker ce champ générique reste une question ouverte, tranchée
 * ailleurs qu'ici.
 *
 * Deux sources de vérité coexistent donc le temps de cette question, et c'est exactement
 * ce qui dérive en silence. Ce test l'interdit : les dates de `CANDIDACY_PERIOD` et celles
 * du seed doivent désigner le même jour.
 */
describe("seed élections : le seed et CANDIDACY_PERIOD ne peuvent pas diverger", () => {
  const senatoriales = ELECTIONS.find((e) => e.slug === "senatoriales-2026");

  it("désigne le même premier jour de dépôt", () => {
    expect(senatoriales?.candidacyOpenDate?.toISOString().slice(0, 10)).toBe(
      CANDIDACY_PERIOD.firstDay
    );
  });

  it("désigne le même dernier jour de dépôt", () => {
    expect(senatoriales?.candidacyDeadline?.toISOString().slice(0, 10)).toBe(
      CANDIDACY_PERIOD.lastDay
    );
  });

  it("place la fin du dépôt avant le scrutin", () => {
    expect(CANDIDACY_PERIOD.lastDay < "2026-09-27").toBe(true);
    expect(senatoriales!.round1Date!.toISOString().slice(0, 10)).toBe("2026-09-27");
  });
});

describe("seed élections : invariants généraux", () => {
  it("n'a pas de slug en double", () => {
    const slugs = ELECTIONS.map((e) => e.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it("ne marque une date comme confirmée que si un premier tour est fixé", () => {
    for (const e of ELECTIONS) {
      if (e.dateConfirmed) expect(e.round1Date, `${e.slug}`).not.toBeNull();
    }
  });
});

describe("seed élections : scrutins passés du lot D des Territoires", () => {
  it.each(["europeennes-2024", "regionales-2021", "departementales-2021"])(
    "%s est terminé, ce qui l'empêche d'apparaître parmi les scrutins à venir",
    (slug) => {
      const e = ELECTIONS.find((x) => x.slug === slug);
      expect(e?.status).toBe("COMPLETED");
      expect(e?.dateConfirmed).toBe(true);
    }
  );

  it("place les régionales et les départementales de 2021 les 20 et 27 juin", () => {
    for (const slug of ["regionales-2021", "departementales-2021"]) {
      const e = ELECTIONS.find((x) => x.slug === slug);
      expect(e?.round1Date?.toISOString().slice(0, 10)).toBe("2021-06-20");
      expect(e?.round2Date?.toISOString().slice(0, 10)).toBe("2021-06-27");
    }
  });

  it("place les européennes de 2024 le 9 juin, en un seul tour", () => {
    const e = ELECTIONS.find((x) => x.slug === "europeennes-2024");
    expect(e?.round1Date?.toISOString().slice(0, 10)).toBe("2024-06-09");
    expect(e?.round2Date).toBeNull();
  });
});
