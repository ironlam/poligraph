/**
 * Closed register of the official sites the measure coverage audit reads for each 2027
 * presidential candidacy (`npm run measures:audit-coverage`, method in
 * docs/editorial/import-mesures-methode.md). Key: the slug of the candidate's fiche.
 *
 * The audit only lists pages to read: being in this register makes no page a source. A measure
 * still needs a primary source that says it, read by a person. An entry is added after the
 * site was opened and its official character checked (legal notice, link from the candidate's
 * own accounts, or sources already admitted for this candidacy), never from memory.
 *
 * Distinct from `candidats-sites.ts`, which admits sites as the announcement of a meeting.
 */

export interface SiteProgramme {
  /** https origin of the site, with the `www.` the site itself uses. */
  origine: string;
  /** Sitemaps to read when robots.txt and the usual addresses give none. */
  sitemaps?: readonly string[];
  /** Pages whose links are read too (default: the home page). Catches PDFs and sites with no sitemap. */
  pages?: readonly string[];
  /**
   * Path prefixes kept on a party site, where most pages speak for the party and not for the
   * candidate. Absent: every content page of the site is kept.
   */
  inclure?: readonly string[];
  /**
   * Words one of which the path must contain (any case), for a party or news site whose
   * addresses name the candidate (a candidate's speeches among a party's daily posts).
   */
  contient?: readonly string[];
}

export const CANDIDATS_SOURCES_PROGRAMME: Readonly<Record<string, readonly SiteProgramme[]>> = {
  // Read on 2026-12-25: sitemap reached (robots.txt or /sitemap.xml), and the site is already
  // the primary source of published measures of this candidacy.
  "antoine-mikolajczak": [{ origine: "https://parti-equinoxe.fr" }],
  "bruno-retailleau": [
    { origine: "https://www.avecretailleau.fr" },
    { origine: "https://republicains.fr" },
  ],
  "clara-egger": [{ origine: "https://solutiondemocratique.fr" }],
  "david-lisnard": [{ origine: "https://www.unenouvelleenergie.fr" }],
  "delphine-batho": [
    { origine: "https://www.delphinebatho.fr" },
    { origine: "https://www.generationecologie.fr" },
  ],
  "dominique-de-villepin": [{ origine: "https://lafrancehumaniste.fr" }],
  "edouard-philippe": [{ origine: "https://www.edouardphilippe.fr" }],
  "fabien-roussel": [
    { origine: "https://fabienroussel2027.fr" }, // admitted in candidats-sites.ts
    { origine: "https://www.pcf.fr", contient: ["roussel", "discours"] },
  ],
  "florian-philippot": [{ origine: "https://les-patriotes.fr" }],
  "francois-asselineau": [{ origine: "https://upr.fr" }],
  "gabriel-attal": [{ origine: "https://attalpresident.fr" }],
  "jean-luc-melenchon": [{ origine: "https://melenchon2027.fr" }],
  // lafranceadulte.fr, source of the measures in base, redirects there since December 2026;
  // the site calls itself official and names La France Adulte.
  "joel-cheve": [{ origine: "https://joelcheve.fr" }],
  "juan-branco": [{ origine: "https://ruches.org" }],
  "natacha-polony": [{ origine: "https://www.npolony.fr" }],
  "nicolas-dupont-aignan": [
    { origine: "https://www.debout-la-france.fr" },
    { origine: "https://www.dupontaignan.fr" },
  ],
  "raphael-glucksmann": [
    { origine: "https://glucks2027.fr" },
    { origine: "https://place-publique.eu", inclure: ["/document/", "/posts/"] },
  ],
  "xavier-bertrand": [{ origine: "https://www.nousfrance.fr" }],
  // Read on 2026-12-25: already primary source of this candidacy, no sitemap reached, so the home
  // page links are read (marinelepen.com, admitted in candidats-sites.ts, does have one). A site
  // that refuses our crawler shows in the report as « aucune page lue ».
  "anasse-kazib": [{ origine: "https://www.revolutionpermanente.fr", contient: ["kazib"] }],
  "emmanuel-dubuisson": [{ origine: "https://dubuisson2027.fr" }],
  "marine-le-pen": [
    { origine: "https://www.marinelepen.com" },
    { origine: "https://rassemblementnational.fr" },
  ],
  "nathalie-arthaud": [{ origine: "https://www.lutte-ouvriere.org" }],
  "remi-revillon-d-apreval": [{ origine: "https://2027.odanie.org" }],
  "selma-labib": [{ origine: "https://npa-revolutionnaires.org" }],
  // Read on 2026-12-25: campaign site named by the candidacy's source; its legal notice names the
  // candidate as director of publication. No sitemap.
  "paul-montserrat": [
    {
      origine: "https://docteur-france2027.fr",
      pages: [
        "https://docteur-france2027.fr/",
        "https://docteur-france2027.fr/le-programme.html",
        "https://docteur-france2027.fr/programme-2027.html",
        "https://docteur-france2027.fr/actualites.html",
      ],
    },
  ],
};
