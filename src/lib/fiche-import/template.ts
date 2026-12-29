import { FICHE_IMPORT_FORMAT } from "./schema";

/**
 * A model to copy and fill. Placeholder values only: the URLs point to no article, so a model
 * imported as is would be refused on its sources and dates long before publication.
 */
export const FICHE_IMPORT_TEMPLATE = {
  format: FICHE_IMPORT_FORMAT,
  politician: {
    firstName: "Prénom",
    lastName: "Nom",
    civility: "M.",
    birthDate: "1950-01-31",
    birthPlace: "Ville de naissance",
    party: { ref: "SIGLE", startDate: null, endDate: null },
  },
  mandates: [
    {
      type: "MAIRE_ARRONDISSEMENT",
      title: "Maire du 3e arrondissement de Paris",
      institution: "Mairie du 3e arrondissement",
      communeId: "75056",
      startDate: "1995-07-03",
      endDate: "2020-07-11",
      isCurrent: false,
      sourceUrl: "https://www.exemple-media.fr/article-election",
    },
  ],
  affairs: [
    {
      title: "Titre factuel de l'affaire",
      description: "Résumé factuel et sourcé, sans adjectif ni intention prêtée.",
      status: "RENVOI_TRIBUNAL",
      category: "AUTRE",
      involvement: "DIRECT",
      isRelatedToMandate: true,
      factsDate: "2019-01-01",
      court: "Tribunal judiciaire de Paris",
      sources: [
        {
          url: "https://www.exemple-media.fr/article-procedure",
          title: "Titre exact de l'article",
          publisher: "Nom du média",
          publishedAt: "2025-02-18",
          sourceType: "PRESSE",
        },
      ],
      events: [
        {
          type: "MISE_EN_EXAMEN",
          date: "2020-10-09",
          occurrence: "HELD",
          title: "Mise en examen",
          sourceUrl: "https://www.exemple-media.fr/article-mise-en-examen",
          sourceTitle: "Titre exact de l'article",
          sourceKind: "PRESS",
        },
        {
          type: "PROCES",
          date: "2027-01-04",
          occurrence: "SCHEDULED",
          title: "Procès prévu",
          court: "Cour criminelle départementale de Paris",
          sourceUrl: "https://www.exemple-media.fr/article-date-proces",
          sourceKind: "PRESS",
        },
      ],
    },
  ],
} as const;

/**
 * Instructions to hand to an assistant that drafts the JSON from sourced research. The rules are
 * the ones the import enforces, plus the editorial ones it cannot check.
 */
export const FICHE_IMPORT_PROMPT = `Produis un seul objet JSON au format "${FICHE_IMPORT_FORMAT}" pour l'import de fiche Poligraph, sans texte autour.

Règles :
- "politician" : soit { "existing": "PG-000123" } (poligraphId ou slug d'une fiche existante), soit firstName, lastName, civility ("M." ou "Mme"), birthDate (AAAA-MM-JJ), birthPlace, et party { "ref": sigle ou slug, "startDate", "endDate" } facultatif (dates AAAA-MM-JJ ou null).
- "mandates" : mandats locaux seulement. type, title, institution, communeId (code INSEE), departmentCode ou regionCode selon le type, startDate et endDate (AAAA, AAAA-MM ou AAAA-MM-JJ), isCurrent, sourceUrl (https) obligatoire.
- Paris, Lyon et Marseille : code de la commune (75056, 69123, 13055), jamais celui d'un arrondissement. Un maire d'arrondissement ou de secteur a le type MAIRE_ARRONDISSEMENT, l'arrondissement va dans le title.
- "affairs" : title, description, status, category, involvement (MENTIONED_ONLY par défaut, DIRECT seulement si la personne est elle-même poursuivie), factsDate, court, sources (url, title, publisher, publishedAt AAAA-MM-JJ, sourceType "PRESSE").
- "events" (chronologie) : type, date (AAAA, AAAA-MM ou AAAA-MM-JJ), occurrence ("HELD" si tenue, "SCHEDULED" si annoncée), title (120 caractères max), court, outcome pour un JUGEMENT ou un ARRET rendu, sourceUrl obligatoire, sourceKind ("PRESS" ou "OFFICIAL").
- Mise à jour d'une fiche existante : partir de l'export de la fiche ("Exporter en JSON"). Une affaire déjà en base garde son "existing" (AF-000123). Un mandat existant se reconnaît à son type, son territoire et sa date de début ; pour le corriger, ajouter "correctionReason" (motif daté, 10 caractères au moins). Un champ omis garde sa valeur, rien n'est supprimé.
- Sources : presse identifiable ou source officielle. Jamais Wikipédia, un blog ou un réseau social. Chaque date vient d'une source que tu as lue.
- Faits seulement : pas d'intention prêtée, pas d'adjectif, présomption d'innocence. Pas de tiret long.
- Une valeur inconnue est omise, jamais devinée.`;
