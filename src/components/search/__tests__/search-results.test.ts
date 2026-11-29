import { describe, expect, it } from "vitest";
import {
  affairResultBadge,
  categorizeResults,
  indexOfResultHref,
  isTerritoireQuery,
  type GlobalSearchResponse,
} from "../search-results";

const EMPTY: GlobalSearchResponse = {
  politicians: [],
  parties: [],
  affairs: [],
  scrutins: [],
  factchecks: [],
  dossiers: [],
  communes: [],
  departements: [],
};

const POLITICIAN = {
  slug: "camille-exemple",
  fullName: "Camille Exemple",
  photoUrl: null,
  party: null,
  partyColor: null,
  mandate: "MAIRE",
};

const commune = (id: string, name: string) => ({
  id,
  name,
  departmentName: "Vienne",
  population: 1000,
});

describe("badge d'un résultat d'affaire", () => {
  it("affiche le statut quand la personne est mise en cause", () => {
    expect(affairResultBadge({ status: "CONDAMNATION_DEFINITIVE", involvement: "DIRECT" })).toBe(
      "Condamnation définitive"
    );
  });

  it("affiche le rôle d'un témoin, jamais le statut de la personne poursuivie", () => {
    expect(affairResultBadge({ status: "CONDAMNATION_DEFINITIVE", involvement: "INDIRECT" })).toBe(
      "Témoin/Secondaire"
    );
  });

  it("la palette de recherche reprend la même règle", () => {
    const categories = categorizeResults({
      ...EMPTY,
      affairs: [
        {
          slug: "a",
          title: "Affaire A",
          status: "CONDAMNATION_DEFINITIVE",
          involvement: "INDIRECT",
          politicianName: "Témoin",
          politicianSlug: "temoin",
        },
      ],
    });
    const affairs = categories.find((c) => c.key === "affairs");
    expect(affairs?.results[0]?.badge).toBe("Témoin/Secondaire");
  });
});

describe("groupe Territoires de la recherche", () => {
  it("remplace le groupe Communes et mène à la page commune Territoires", () => {
    const categories = categorizeResults({ ...EMPTY, communes: [commune("86194", "Poitiers")] });
    expect(categories.map((c) => c.label)).toEqual(["Territoires"]);
    expect(categories[0]?.results[0]).toMatchObject({
      href: "/territoires/communes/poitiers-86194",
      primary: "Poitiers",
      secondary: "Commune, Vienne",
    });
  });

  it("montre les départements renvoyés, vers leur page département", () => {
    const categories = categorizeResults({
      ...EMPTY,
      departements: [{ code: "86", name: "Vienne", slug: "vienne" }],
    });
    expect(categories[0]?.results[0]).toMatchObject({
      href: "/territoires/departements/vienne",
      primary: "Vienne",
      secondary: "Département (86)",
    });
  });

  it("accepte une réponse sans départements", () => {
    const { departements: _omitted, ...withoutDepartements } = EMPTY;
    expect(categorizeResults(withoutDepartements)).toEqual([]);
  });

  it("place Territoires en tête pour un code postal", () => {
    const data = {
      ...EMPTY,
      politicians: [POLITICIAN],
      communes: [commune("86194", "Poitiers")],
    };
    expect(categorizeResults(data, "86000").map((c) => c.key)).toEqual([
      "territoires",
      "politicians",
    ]);
  });

  it("place Territoires en tête pour le nom exact d'une commune, même avec des personnes", () => {
    const data = {
      ...EMPTY,
      politicians: [{ ...POLITICIAN, fullName: "Jean Poitiers" }],
      communes: [commune("86194", "Poitiers")],
    };
    expect(categorizeResults(data, "poitiers").map((c) => c.key)).toEqual([
      "territoires",
      "politicians",
    ]);
  });

  it("place Territoires en tête pour un début de nom de commune sans personne correspondante", () => {
    const data = { ...EMPTY, communes: [commune("99001", "Saint-Exemple")] };
    expect(isTerritoireQuery("saint-ex", data)).toBe(true);
  });

  it("laisse Politiques en tête pour un nom de personne", () => {
    const data = {
      ...EMPTY,
      politicians: [POLITICIAN],
      communes: [commune("99002", "Camille-sur-Mer")],
    };
    expect(categorizeResults(data, "Camille").map((c) => c.key)).toEqual([
      "politicians",
      "territoires",
    ]);
  });

  it("garde l'ordre par défaut sans requête", () => {
    const data = { ...EMPTY, politicians: [POLITICIAN], communes: [commune("86194", "Poitiers")] };
    expect(categorizeResults(data).map((c) => c.key)).toEqual(["politicians", "territoires"]);
  });
});

describe("personnes dans les résultats de recherche", () => {
  it("reprend les deux badges de condamnation définitive des fiches", () => {
    const [people] = categorizeResults({
      ...EMPTY,
      politicians: [
        { ...POLITICIAN, hasProbityConviction: true, hasPoliticalFinancingConviction: true },
      ],
    });
    expect(people?.results[0]?.flags?.map((flag) => flag.label)).toEqual([
      "Condamnation (probité)",
      "Financement politique illégal",
    ]);
  });

  it("n'affiche aucun badge sans condamnation définitive", () => {
    const [people] = categorizeResults({ ...EMPTY, politicians: [POLITICIAN] });
    expect(people?.results[0]?.flags).toEqual([]);
  });

  it("signale des noms seulement proches de la requête", () => {
    const [people] = categorizeResults({
      ...EMPTY,
      politicians: [POLITICIAN],
      politicianMatch: "approximate",
    });
    expect(people?.label).toBe("Politiques (orthographe proche)");
  });
});

describe("raccourcis et requêtes de parti", () => {
  const rn = {
    slug: "rassemblement-national",
    name: "Rassemblement National",
    shortName: "RN",
    color: null,
    memberCount: 175,
  };
  const bernard = {
    slug: "bernard",
    fullName: "Bernard Durand",
    photoUrl: null,
    party: null,
    partyColor: null,
    mandate: null,
  };

  it("place les partis avant les personnes quand la requête nomme un parti", () => {
    const keys = categorizeResults(
      { ...EMPTY, politicians: [bernard], parties: [rn], partyQuery: true },
      "rn"
    ).map((c) => c.key);
    expect(keys).toEqual(["parties", "politicians"]);
  });

  it("garde les personnes en tête sinon", () => {
    const keys = categorizeResults({ ...EMPTY, politicians: [bernard], parties: [rn] }, "ber").map(
      (c) => c.key
    );
    expect(keys).toEqual(["politicians", "parties"]);
  });

  it("met les raccourcis tout en haut", () => {
    const categories = categorizeResults(
      {
        ...EMPTY,
        parties: [rn],
        partyQuery: true,
        shortcuts: [{ label: "Candidats", href: "/c" }],
      },
      "candidats"
    );
    expect(categories[0]).toEqual({
      key: "shortcuts",
      label: "Raccourcis",
      results: [{ href: "/c", primary: "Candidats" }],
    });
  });
});

describe("indexOfResultHref", () => {
  const categories = [
    { key: "shortcuts", label: "Raccourcis", results: [{ href: "/a", primary: "A" }] },
    {
      key: "politicians",
      label: "Politiques",
      results: [
        { href: "/politiques/x", primary: "X" },
        { href: "/politiques/y", primary: "Y" },
      ],
    },
  ];

  it("suit le résultat choisi quand le serveur réordonne la liste", () => {
    expect(indexOfResultHref(categories, "/politiques/y")).toBe(2);
  });

  it("ne sélectionne rien si le résultat a disparu ou si rien n'était choisi", () => {
    expect(indexOfResultHref(categories, "/politiques/z")).toBe(-1);
    expect(indexOfResultHref(categories, null)).toBe(-1);
  });
});
