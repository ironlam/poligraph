import { describe, expect, it } from "vitest";
import {
  adresseEnLigne,
  ficheCoordonneesSchema,
  ficheParTerritoire,
  lignesHoraires,
  lireFicheAnnuaire,
  planCoordonnees,
  type FicheAnnuaire,
} from "../coordonnees";

const FICHE_URL = "https://lannuaire.service-public.gouv.fr/bretagne/finistere/abc";

/** A row of the directory, in the shape its export gives: lists held as JSON text. */
function ligne(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "abc",
    nom: "Mairie - Quimper",
    pivot: JSON.stringify([{ type_service_local: "mairie", code_insee_commune: ["29232"] }]),
    code_insee_commune: "29232",
    adresse: JSON.stringify([
      {
        type_adresse: "Adresse",
        complement1: "",
        complement2: "Hôtel de ville",
        numero_voie: "44 place Saint-Corentin",
        service_distribution: "",
        code_postal: "29000",
        nom_commune: "Quimper",
      },
      {
        type_adresse: "Adresse postale",
        complement1: "",
        complement2: "",
        numero_voie: "",
        service_distribution: "CS 26004",
        code_postal: "29107",
        nom_commune: "Quimper Cedex",
      },
    ]),
    telephone: JSON.stringify([{ valeur: "02 98 98 89 89", description: "" }]),
    adresse_courriel: "contact@quimper.example",
    site_internet: JSON.stringify([
      { libelle: "Prise de rendez-vous", valeur: "https://rdv.quimper.example/" },
      { libelle: "", valeur: "https://www.quimper.example/" },
    ]),
    plage_ouverture: JSON.stringify([
      {
        nom_jour_debut: "Lundi",
        nom_jour_fin: "Vendredi",
        valeur_heure_debut_1: "08:30:00",
        valeur_heure_fin_1: "12:00:00",
        valeur_heure_debut_2: "13:30:00",
        valeur_heure_fin_2: "17:00:00",
      },
      {
        nom_jour_debut: "Samedi",
        nom_jour_fin: "Samedi",
        valeur_heure_debut_1: "09:00:00",
        valeur_heure_fin_1: "12:00:00",
        valeur_heure_debut_2: "",
        valeur_heure_fin_2: "",
      },
    ]),
    commentaire_plage_ouverture: null,
    url_service_public: FICHE_URL,
    date_modification_datetime: "2026-09-01T09:26:15+00:00",
    ...over,
  };
}

describe("lireFicheAnnuaire", () => {
  it("lit la fiche d'une mairie telle que l'annuaire la donne", () => {
    const lue = lireFicheAnnuaire(ligne())!;
    expect(lue).toMatchObject({
      niveau: "COM",
      code: "29232",
      ficheId: "abc",
      modifieLe: "2026-09-01T09:26:15.000Z",
    });
    expect(lue.fiche).toEqual({
      nom: "Mairie - Quimper",
      adresse: {
        lignes: ["Hôtel de ville", "44 place Saint-Corentin"],
        codePostal: "29000",
        commune: "Quimper",
      },
      adressePostale: { lignes: ["CS 26004"], codePostal: "29107", commune: "Quimper Cedex" },
      telephone: "02 98 98 89 89",
      courriel: "contact@quimper.example",
      // The entry without a label is the site itself; the labelled one is a booking page.
      siteWeb: "https://www.quimper.example/",
      horaires: [
        {
          du: "Lundi",
          au: "Vendredi",
          heures: [
            ["08:30", "12:00"],
            ["13:30", "17:00"],
          ],
        },
        { du: "Samedi", au: "Samedi", heures: [["09:00", "12:00"]] },
      ],
      horairesNote: null,
      ficheUrl: FICHE_URL,
    });
    // What is stored is what the reader accepts back.
    expect(ficheCoordonneesSchema.safeParse(lue.fiche).success).toBe(true);
  });

  it("laisse vide ce que la fiche ne donne pas ou donne mal, sans rien compléter", () => {
    const { fiche } = lireFicheAnnuaire(
      ligne({
        adresse: null,
        telephone: "[]",
        adresse_courriel: "pas une adresse",
        site_internet: JSON.stringify([{ libelle: "", valeur: "javascript:alert(1)" }]),
        plage_ouverture: "illisible",
      })
    )!;
    expect(fiche).toMatchObject({
      adresse: null,
      adressePostale: null,
      telephone: null,
      courriel: null,
      siteWeb: null,
      horaires: [],
    });
  });

  it("garde la première adresse d'un champ courriel qui en porte plusieurs", () => {
    const { fiche } = lireFicheAnnuaire(ligne({ adresse_courriel: "a@b.example; c@d.example" }))!;
    expect(fiche.courriel).toBe("a@b.example");
  });

  it("n'affiche aucun horaire quand une plage de la semaine est illisible", () => {
    const plages = JSON.parse(ligne().plage_ouverture as string) as Array<Record<string, string>>;
    plages[1]!.valeur_heure_fin_1 = "midi";
    const { fiche } = lireFicheAnnuaire(ligne({ plage_ouverture: JSON.stringify(plages) }))!;
    expect(fiche.horaires).toEqual([]);
  });

  it.each([
    "Mairie déléguée - Mougon",
    "Mairie annexe - Cheux",
    "Mairie - Saint-Malo - annexe de Paramé",
    "Mairie - Saint-Malo - Antenne administrative de Bougainville",
  ])("écarte une mairie secondaire (%s)", (nom) => {
    expect(lireFicheAnnuaire(ligne({ nom }))).toBeNull();
  });

  it("rattache un conseil départemental et un conseil régional par la commune de leur siège", () => {
    const pivot = (type: string) => JSON.stringify([{ type_service_local: type }]);
    // The seat of the Rhône council is filed under an arrondissement of Lyon.
    expect(
      lireFicheAnnuaire(
        ligne({
          nom: "Conseil départemental - Rhône",
          pivot: pivot("cg"),
          code_insee_commune: "69383",
        })
      )
    ).toMatchObject({ niveau: "DEP", code: "69" });
    expect(
      lireFicheAnnuaire(
        ligne({
          nom: "Conseil départemental - Guadeloupe",
          pivot: pivot("cg"),
          code_insee_commune: "97105",
        })
      )
    ).toMatchObject({ niveau: "DEP", code: "971" });
    expect(
      lireFicheAnnuaire(
        ligne({
          nom: "Conseil régional - Bretagne",
          pivot: pivot("cr"),
          code_insee_commune: "35238",
        })
      )
    ).toMatchObject({ niveau: "REG", code: "53" });
  });

  it.each([
    ["Conseil de Paris", "cg", "75104"],
    ["Collectivité européenne d'Alsace", "cg", "67482"],
    ["Gouvernement de la Polynésie française", "cg", "98735"],
    ["Collectivité de Corse", "cr", "2A004"],
  ])("laisse de côté une assemblée à statut particulier (%s)", (nom, type, code) => {
    const pivot = JSON.stringify([{ type_service_local: type }]);
    expect(lireFicheAnnuaire(ligne({ nom, pivot, code_insee_commune: code }))).toBeNull();
  });

  it("refuse une ligne sans identifiant, sans date ou dont le lien sort de l'annuaire", () => {
    expect(lireFicheAnnuaire(ligne({ id: "" }))).toBeNull();
    expect(lireFicheAnnuaire(ligne({ date_modification_datetime: null }))).toBeNull();
    expect(lireFicheAnnuaire(ligne({ url_service_public: "https://exemple.fr/fiche" }))).toBeNull();
    expect(lireFicheAnnuaire(null)).toBeNull();
  });
});

const fiche = (code: string, nom: string, over: Partial<FicheAnnuaire> = {}): FicheAnnuaire => ({
  ...lireFicheAnnuaire(ligne({ nom, code_insee_commune: code, id: `${code}-${nom}` }))!,
  ...over,
});

describe("ficheParTerritoire", () => {
  const noms = new Map([
    ["56197", "Val d'Oust"],
    ["35163", "Luitré-Dompierre"],
    ["29232", "Quimper"],
  ]);

  it("garde, parmi plusieurs mairies, celle qui porte le nom de la commune", () => {
    const { retenues, ambigues } = ficheParTerritoire(
      [
        fiche("29232", "Mairie - Quimper"),
        fiche("56197", "Mairie - La Chapelle-Caro"),
        fiche("56197", "Mairie - Val-d'Oust"),
        fiche("56197", "Mairie - Quily"),
      ],
      noms
    );
    expect(retenues.map((f) => f.fiche.nom)).toEqual(["Mairie - Quimper", "Mairie - Val-d'Oust"]);
    expect(ambigues).toEqual([]);
  });

  it("ne choisit pas quand aucune ne porte le nom de la commune", () => {
    const { retenues, ambigues } = ficheParTerritoire(
      [fiche("35163", "Mairie - Dompierre-du-Chemin"), fiche("35163", "Mairie - Luitré")],
      noms
    );
    expect(retenues).toEqual([]);
    expect(ambigues).toEqual(["COM:35163"]);
  });
});

describe("planCoordonnees", () => {
  const quimper = fiche("29232", "Mairie - Quimper");
  const stockee = { ficheId: quimper.ficheId, modifieLe: quimper.modifieLe };

  it("n'écrit rien quand l'annuaire n'a pas modifié la fiche", () => {
    const plan = planCoordonnees([quimper], new Map([["COM:29232", stockee]]));
    expect(plan).toEqual({ aEcrire: [], inchangees: 1, aRetirer: [] });
  });

  it("écrit une fiche nouvelle, modifiée ou remplacée, et retire celle que l'annuaire n'a plus", () => {
    const nouvelle = fiche("56197", "Mairie - Val-d'Oust");
    const plan = planCoordonnees(
      [{ ...quimper, modifieLe: "2026-12-01T00:00:00.000Z" }, nouvelle],
      new Map([
        ["COM:29232", stockee],
        ["COM:35163", { ficheId: "x", modifieLe: "2026-01-01T00:00:00.000Z" }],
      ])
    );
    expect(plan.aEcrire.map((f) => f.code)).toEqual(["29232", "56197"]);
    expect(plan.inchangees).toBe(0);
    expect(plan.aRetirer).toEqual(["COM:35163"]);
    expect(
      planCoordonnees([{ ...quimper, ficheId: "autre" }], new Map([["COM:29232", stockee]])).aEcrire
    ).toHaveLength(1);
  });
});

describe("affichage", () => {
  it("écrit les horaires par plage de jours", () => {
    const { horaires } = lireFicheAnnuaire(ligne())!.fiche;
    expect(lignesHoraires(horaires)).toEqual([
      "Lundi au vendredi : 8 h 30 à 12 h, 13 h 30 à 17 h",
      "Samedi : 9 h à 12 h",
    ]);
  });

  it("écrit l'adresse sur une ligne", () => {
    expect(adresseEnLigne(lireFicheAnnuaire(ligne())!.fiche.adresse!)).toBe(
      "Hôtel de ville, 44 place Saint-Corentin, 29000 Quimper"
    );
  });
});
