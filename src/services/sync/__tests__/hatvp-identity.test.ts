import { describe, expect, it } from "vitest";
import { MandateType } from "@/generated/prisma";
import {
  MAX_UNMATCHED_NATIONAL_RATE,
  declarationDocumentUrl,
  groupHatvpPersons,
  hatvpIdentityKeys,
  hatvpNameKey,
  isNationalDeclarant,
  contradictsBirthDate,
  isIdentifierProof,
  needsBirthDate,
  partitionMixedPages,
  parseHatvpBirthDate,
  resolveHatvpIdentity,
  summarizeUnmatched,
  unmatchedNationalRate,
  type HatvpIdentityIndex,
  type KnownPolitician,
} from "@/services/sync/hatvp-identity";
import type { HATVPCSV } from "@/services/sync/types";

function row(overrides: Partial<HATVPCSV>): HATVPCSV {
  return {
    civilite: "M.",
    prenom: "Xavier",
    nom: "BERTRAND",
    classement: "bertrandaaaxavier1234",
    type_mandat: "region",
    qualite: "Président du conseil régional",
    type_document: "di",
    departement: "",
    date_publication: "2022-03-01",
    date_depot: "2021-09-01",
    nom_fichier: "bertrand-xavier-di1234-region.pdf",
    url_dossier: "/pages_nominatives/bertrand-xavier",
    open_data: "bertrand-xavier-di1234-region.xml",
    statut_publication: "Livrée",
    id_origine: "",
    url_photo: "",
    ...overrides,
  };
}

function index(overrides: Partial<HatvpIdentityIndex> = {}): HatvpIdentityIndex {
  return {
    byHatvpId: new Map(),
    byParliamentId: new Map(),
    byName: new Map(),
    birthDateById: new Map(),
    ...overrides,
  };
}

function known(id: string, overrides: Partial<KnownPolitician> = {}): KnownPolitician {
  return { id, birthDate: null, mandates: [], ...overrides };
}

const person = (...rows: HATVPCSV[]) => groupHatvpPersons(rows)[0]!;
const day = (iso: string) => new Date(`${iso}T00:00:00Z`);

describe("regroupement des déclarants HATVP", () => {
  it("réunit sous un même déclarant un siège et un mandat local", () => {
    const persons = groupHatvpPersons([
      row({ type_mandat: "depute", id_origine: "841729" }),
      row({ type_mandat: "region" }),
      row({ classement: "autre1", prenom: "Nicolas" }),
    ]);
    expect(persons).toHaveLength(2);
    expect(persons[0]!.rows).toHaveLength(2);
  });

  it("ne retient comme déclaration que ce que la HATVP a publié", () => {
    const edouard = person(
      row({
        prenom: "Edouard",
        nom: "PHILIPPE",
        classement: "philippeaaaedouard1",
        type_mandat: "commune",
        statut_publication: "Déclaration déposée - publication à venir",
      })
    );
    expect(edouard.rows).toHaveLength(1);
    expect(edouard.published).toHaveLength(0);
    expect(edouard.pending).toHaveLength(1);
  });

  it("ne compte pas en attente une publication en préfecture, une dispense ou un dépôt en cours", () => {
    for (const statut_publication of [
      "Déclaration déposée - publication en préfecture à venir",
      "dispense",
      "En cours",
      "Déclaration non déposée",
    ]) {
      expect(person(row({ statut_publication })).pending).toHaveLength(0);
    }
  });
});

describe("clé de nom", () => {
  it("ignore accents, casse, traits d'union et apostrophes", () => {
    expect(hatvpNameKey("Edouard", "PHILIPPE")).toBe(hatvpNameKey("Édouard", "Philippe"));
    expect(hatvpNameKey("Nicolas", "DUPONT-AIGNAN")).toBe(hatvpNameKey("Nicolas", "Dupont Aignan"));
    expect(hatvpNameKey("Jean", "D'ORMESSON")).toBe(hatvpNameKey("Jean", "d’Ormesson"));
    expect(hatvpNameKey("Fabien", "ROUSSEL")).not.toBe(hatvpNameKey("Fabienne", "ROUSSEL"));
  });
});

describe("preuve d'identité", () => {
  it("reconnaît David Lisnard par l'identifiant HATVP déjà connu, quel que soit le mandat déclaré", () => {
    const lisnard = person(
      row({
        prenom: "David",
        nom: "LISNARD",
        classement: "lisnardaaadavid5919",
        type_mandat: "departement",
        url_dossier: "/pages_nominatives/lisnard-david",
      })
    );
    expect(hatvpIdentityKeys(lisnard.rows[0]!)).toEqual([
      "lisnardaaadavid5919",
      "pages_nominatives/lisnard-david",
    ]);
    const idx = index({ byHatvpId: new Map([["pages_nominatives/lisnard-david", "p-lisnard"]]) });
    expect(needsBirthDate(lisnard, idx)).toBe(false);
    expect(resolveHatvpIdentity(lisnard, idx, null)).toEqual({
      politicianId: "p-lisnard",
      proof: "HATVP_ID",
    });
  });

  it("reconnaît un député par son identifiant de l'Assemblée, sous ses deux écritures", () => {
    const depute = person(row({ type_mandat: "depute", id_origine: "841729" }));
    const idx = index({ byParliamentId: new Map([["AN:PA841729", "p-depute"]]) });
    expect(resolveHatvpIdentity(depute, idx, null)).toEqual({
      politicianId: "p-depute",
      proof: "PARLIAMENT_ID",
    });
  });

  it("reconnaît un sénateur dont le matricule est stocké sans sa lettre finale", () => {
    const senateur = person(row({ type_mandat: "senateur", id_origine: "04086Q" }));
    const idx = index({ byParliamentId: new Map([["SENAT:04086", "p-senateur"]]) });
    expect(resolveHatvpIdentity(senateur, idx, null)).toMatchObject({ politicianId: "p-senateur" });
  });

  it("rattache Xavier Bertrand par sa date de naissance", () => {
    const bertrand = person(row({}));
    const idx = index({
      byName: new Map([
        [
          hatvpNameKey("Xavier", "Bertrand"),
          [
            known("p-bertrand", { birthDate: day("1965-03-21") }),
            known("p-homonyme", { birthDate: day("1980-01-02") }),
          ],
        ],
      ]),
    });
    expect(needsBirthDate(bertrand, idx)).toBe(true);
    expect(resolveHatvpIdentity(bertrand, idx, day("1965-03-21"))).toEqual({
      politicianId: "p-bertrand",
      proof: "BIRTH_DATE",
    });
  });

  it("refuse un homonyme né un autre jour", () => {
    const bertrand = person(row({}));
    const idx = index({
      byName: new Map([
        [
          hatvpNameKey("Xavier", "Bertrand"),
          [
            known("p-homonyme", {
              birthDate: day("1980-01-02"),
              mandates: [{ type: MandateType.PRESIDENT_REGION, departmentCode: null }],
            }),
          ],
        ],
      ]),
    });
    expect(resolveHatvpIdentity(bertrand, idx, day("1965-03-21"))).toEqual({
      politicianId: null,
      refusal: "BIRTH_DATE_MISMATCH",
    });
  });

  it("ne confond pas deux prénoms : Nicolas Bertrand n'est pas Xavier Bertrand", () => {
    const nicolas = person(row({ prenom: "Nicolas", classement: "bertrandaaanicolas1" }));
    const idx = index({
      byName: new Map([[hatvpNameKey("Xavier", "Bertrand"), [known("p-bertrand")]]]),
    });
    expect(resolveHatvpIdentity(nicolas, idx, null)).toEqual({
      politicianId: null,
      refusal: "NO_NAMESAKE",
    });
  });

  it("à défaut de date de naissance, n'accepte qu'un homonyme unique tenant le mandat déclaré", () => {
    const bertrand = person(row({}));
    const key = hatvpNameKey("Xavier", "Bertrand");
    const president = known("p-bertrand", {
      mandates: [{ type: MandateType.PRESIDENT_REGION, departmentCode: null }],
    });
    const maire = known("p-maire", {
      mandates: [{ type: MandateType.MAIRE, departmentCode: "02" }],
    });

    expect(
      resolveHatvpIdentity(bertrand, index({ byName: new Map([[key, [president, maire]]]) }), null)
    ).toEqual({ politicianId: "p-bertrand", proof: "MANDATE" });

    expect(
      resolveHatvpIdentity(bertrand, index({ byName: new Map([[key, [maire]]]) }), null)
    ).toEqual({ politicianId: null, refusal: "NOT_CONFIRMED" });

    const autrePresident = known("p-autre", {
      mandates: [{ type: MandateType.CONSEILLER_REGIONAL, departmentCode: null }],
    });
    expect(
      resolveHatvpIdentity(
        bertrand,
        index({ byName: new Map([[key, [president, autrePresident]]]) }),
        null
      )
    ).toEqual({ politicianId: null, refusal: "HOMONYMS" });
  });

  it("écarte un mandat du même échelon tenu dans un autre département", () => {
    const maire = person(
      row({
        prenom: "Jean",
        nom: "MARTIN",
        classement: "m1",
        type_mandat: "commune",
        departement: "59",
      })
    );
    const key = hatvpNameKey("Jean", "Martin");
    const ailleurs = known("p-13", {
      mandates: [{ type: MandateType.MAIRE, departmentCode: "13" }],
    });
    const ici = known("p-59", { mandates: [{ type: MandateType.MAIRE, departmentCode: "59" }] });
    expect(
      resolveHatvpIdentity(maire, index({ byName: new Map([[key, [ailleurs, ici]]]) }), null)
    ).toEqual({ politicianId: "p-59", proof: "MANDATE" });
    expect(
      resolveHatvpIdentity(maire, index({ byName: new Map([[key, [ailleurs]]]) }), null)
    ).toMatchObject({ refusal: "NOT_CONFIRMED" });
  });

  it("refuse deux homonymes nés le même jour", () => {
    const bertrand = person(row({}));
    const idx = index({
      byName: new Map([
        [
          hatvpNameKey("Xavier", "Bertrand"),
          [
            known("a", { birthDate: day("1965-03-21") }),
            known("b", { birthDate: day("1965-03-21") }),
          ],
        ],
      ]),
    });
    expect(resolveHatvpIdentity(bertrand, idx, day("1965-03-21"))).toMatchObject({
      refusal: "HOMONYMS",
    });
  });
});

describe("date de naissance publiée", () => {
  it("lit la date du fichier de déclaration", () => {
    const xml = "<declarant><dateNaissance>21/03/1965</dateNaissance></declarant>";
    expect(parseHatvpBirthDate(xml)?.toISOString()).toBe("1965-03-21T00:00:00.000Z");
  });

  it("rend null quand le fichier n'en donne pas", () => {
    expect(parseHatvpBirthDate("<declarant><nom>X</nom></declarant>")).toBeNull();
    expect(parseHatvpBirthDate("<dateNaissance>[Données non publiées]</dateNaissance>")).toBeNull();
  });
});

describe("déclaration de patrimoine d'un parlementaire", () => {
  it("ne donne aucun lien vers le document : il n'est consultable qu'en préfecture", () => {
    for (const type_mandat of ["depute", "senateur", "europe", "commune", "region"]) {
      for (const type_document of ["dsp", "dspm", "dspfm"]) {
        expect(
          declarationDocumentUrl({ type_mandat, type_document, nom_fichier: "x-dsp1-depute.pdf" })
        ).toBeNull();
      }
    }
  });

  it("garde le lien d'une déclaration d'intérêts, et du patrimoine d'un membre du Gouvernement", () => {
    expect(
      declarationDocumentUrl({
        type_mandat: "depute",
        type_document: "dia",
        nom_fichier: "x-dia.pdf",
      })
    ).toBe("https://www.hatvp.fr/livraison/dossiers/x-dia.pdf");
    expect(
      declarationDocumentUrl({
        type_mandat: "gouvernement",
        type_document: "dsp",
        nom_fichier: "x-dsp-gouvernement.pdf",
      })
    ).toBe("https://www.hatvp.fr/livraison/dossiers/x-dsp-gouvernement.pdf");
    expect(
      declarationDocumentUrl({ type_mandat: "depute", type_document: "dia", nom_fichier: "" })
    ).toBeNull();
  });
});

describe("compteur des non rapprochés", () => {
  it("ne compte comme nationaux que les mandats que le site doit tous connaître", () => {
    expect(isNationalDeclarant(person(row({ type_mandat: "depute" })))).toBe(true);
    expect(isNationalDeclarant(person(row({ type_mandat: "commune" })))).toBe(false);
  });

  it("calcule la part non rapprochée, et tient un seuil d'échec sous 10 %", () => {
    expect(unmatchedNationalRate(0, 0)).toBe(0);
    expect(unmatchedNationalRate(95, 5)).toBe(0.05);
    expect(MAX_UNMATCHED_NATIONAL_RATE).toBeLessThan(0.1);
  });

  it("ventile les refus par type de mandat et par motif", () => {
    expect(
      summarizeUnmatched([
        {
          name: "A",
          typesMandat: ["commune"],
          refusal: "NO_NAMESAKE",
          publishedDeclarations: 1,
          national: false,
        },
        {
          name: "B",
          typesMandat: ["commune", "epci"],
          refusal: "HOMONYMS",
          publishedDeclarations: 2,
          national: false,
        },
        {
          name: "C",
          typesMandat: ["commune"],
          refusal: "NO_NAMESAKE",
          publishedDeclarations: 1,
          national: false,
        },
      ])
    ).toEqual({ commune: { NO_NAMESAKE: 2, HOMONYMS: 1 }, epci: { HOMONYMS: 1 } });
  });
});

describe("contradictsBirthDate", () => {
  const published = new Date(Date.UTC(1954, 1, 24));

  it("flags a page that holds another day than the one the declarant publishes", () => {
    expect(contradictsBirthDate(new Date("1964-03-26T12:00:00Z"), published)).toBe(true);
  });

  it("accepts the same day whatever the stored hour", () => {
    expect(contradictsBirthDate(new Date("1954-02-24T12:00:00Z"), published)).toBe(false);
    expect(contradictsBirthDate(new Date("1954-02-24T00:00:00Z"), published)).toBe(false);
  });

  it("flags the day before even when the timestamps are less than a day apart", () => {
    expect(contradictsBirthDate(new Date("1954-02-23T12:00:00Z"), published)).toBe(true);
  });

  it("accepts a date stored as Paris midnight", () => {
    expect(contradictsBirthDate(new Date("1954-02-23T23:00:00Z"), published)).toBe(false);
  });

  it("says nothing when either side is unknown", () => {
    expect(contradictsBirthDate(null, published)).toBe(false);
    expect(contradictsBirthDate(new Date("1964-03-26T12:00:00Z"), null)).toBe(false);
  });
});

describe("isIdentifierProof", () => {
  it("is true for the proofs that do not read the birth date", () => {
    expect(isIdentifierProof("HATVP_ID")).toBe(true);
    expect(isIdentifierProof("PARLIAMENT_ID")).toBe(true);
    expect(isIdentifierProof("BIRTH_DATE")).toBe(false);
    expect(isIdentifierProof("MANDATE")).toBe(false);
  });
});

describe("partitionMixedPages", () => {
  const born1954 = new Date(Date.UTC(1954, 1, 24));
  const born1964 = new Date(Date.UTC(1964, 2, 26));
  const mixed = new Set(["p-mixed"]);
  const senator = {
    name: "senator",
    politicianId: "p-mixed",
    proof: "PARLIAMENT_ID" as const,
    publishedBirthDate: born1954,
  };
  const other = {
    name: "other",
    politicianId: "p-clean",
    proof: "BIRTH_DATE" as const,
    publishedBirthDate: born1964,
  };
  const names = (entries: Array<{ name: string }>) => entries.map((entry) => entry.name).sort();

  it("keeps writing a declarant proved by identifier: the HATVP mistypes dates too", () => {
    const { writable, held } = partitionMixedPages([senator, other], mixed);
    expect(names(writable)).toEqual(["other", "senator"]);
    expect(held).toEqual([]);
  });

  it("holds a namesake drawn to the page by its birth date, whichever comes first", () => {
    const namesake = { ...other, name: "namesake", politicianId: "p-mixed" };
    for (const order of [
      [senator, namesake, other],
      [namesake, other, senator],
    ]) {
      const { writable, held } = partitionMixedPages(order, mixed);
      expect(names(writable)).toEqual(["other", "senator"]);
      expect(names(held)).toEqual(["namesake"]);
    }
  });

  it("holds everyone when two identifiers of one page publish different birth dates", () => {
    const absorbed = {
      name: "absorbed",
      politicianId: "p-mixed",
      proof: "HATVP_ID" as const,
      publishedBirthDate: born1964,
    };
    for (const order of [
      [senator, absorbed, other],
      [absorbed, senator, other],
    ]) {
      const { writable, held } = partitionMixedPages(order, mixed);
      expect(names(writable)).toEqual(["other"]);
      expect(names(held)).toEqual(["absorbed", "senator"]);
    }
  });

  it("holds a filing awaiting publication on a page two identified declarants share", () => {
    // A pending filing has no birth date: only the published matches beside it can show the
    // page mixes two people, so both kinds are partitioned together.
    const absorbed = {
      name: "absorbed",
      politicianId: "p-mixed",
      proof: "HATVP_ID" as const,
      publishedBirthDate: born1964,
    };
    const pending = {
      name: "pending",
      politicianId: "p-mixed",
      proof: "HATVP_ID" as const,
      publishedBirthDate: null,
    };
    expect(names(partitionMixedPages([pending], mixed).held)).toEqual([]);
    const { writable, held } = partitionMixedPages([senator, absorbed, other, pending], mixed);
    expect(names(writable)).toEqual(["other"]);
    expect(names(held)).toEqual(["absorbed", "pending", "senator"]);
  });

  it("treats two identifiers of the same person as one", () => {
    const variant = { ...senator, name: "variant", proof: "HATVP_ID" as const };
    const { held } = partitionMixedPages([senator, variant], mixed);
    expect(held).toEqual([]);
  });

  it("writes everyone when no page is mixed", () => {
    const namesake = { ...other, name: "namesake", politicianId: "p-mixed" };
    const { writable, held } = partitionMixedPages([senator, namesake, other], new Set());
    expect(writable).toHaveLength(3);
    expect(held).toEqual([]);
  });
});
