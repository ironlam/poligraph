import { z } from "zod";
import { CONSEIL_DOCUMENTS, type ConseilDocument } from "@/config/conseil-municipal";
import { getJuridictionFinanciere } from "@/config/juridictions-financieres";

/**
 * Events of the "fil du territoire" (Territoires v2, lot B). Pure. An event is a type, a date
 * and a few structured fields; the sentence is rendered from those fields by a template. A
 * payload that does not match the schema of its type is never shown.
 */

const nom = z.string().trim().min(1).max(120);

const changementMaire = z.strictObject({
  type: z.literal("CHANGEMENT_MAIRE"),
  /** Full name of the mayor the register now lists. */
  nom,
  /** Full name of the previous mayor, when the previous import named one. */
  predecesseur: nom.nullable(),
});

const changementPresident = z.strictObject({
  type: z.literal("CHANGEMENT_PRESIDENT"),
  conseil: z.enum(["DEPARTEMENTAL", "REGIONAL"]),
  nom,
  predecesseur: nom.nullable(),
});

const resultatElection = z.strictObject({
  type: z.literal("RESULTAT_ELECTION"),
  /** Slug of the election page the result is published on. */
  electionSlug: z.string().regex(/^[a-z0-9-]{1,80}$/),
  /** Label of the election as the site writes it: "Municipales 2026". */
  electionLabel: z.string().trim().min(1).max(80),
  tour: z.union([z.literal(1), z.literal(2)]),
});

/**
 * The council elected a mayor on that day. Says nothing of who held the office before: true
 * for a re-elected mayor as for a first term, which `CHANGEMENT_MAIRE` without a predecessor
 * ("devient maire") is not.
 */
const electionMaire = z.strictObject({
  type: z.literal("ELECTION_MAIRE"),
  nom,
});

/** Senatorial election in one department: the number of seats filled, nobody named. */
const electionSenateurs = z.strictObject({
  type: z.literal("ELECTION_SENATEURS"),
  electionSlug: resultatElection.shape.electionSlug,
  electionLabel: resultatElection.shape.electionLabel,
  sieges: z.number().int().min(1).max(20),
});

/**
 * A regional or territorial audit chamber published a final observations report on the
 * territory. Facts only: the chamber, the report title and the opening of that title naming the
 * body, as the source writes it. Nothing of the chamber's own assessment.
 */
const rapportCrc = z.strictObject({
  type: z.literal("RAPPORT_CRC"),
  juridictionId: z
    .number()
    .int()
    .refine((id) => getJuridictionFinanciere(id) !== undefined),
  /** Only final observations reports are kept; budget opinions are left out. */
  document: z.literal("RAPPORT_OBSERVATIONS_DEFINITIVES"),
  /** "Département de la Meuse", "Commune d'Aizier": the source's own preposition and article. */
  collectivite: z
    .string()
    .trim()
    .regex(/^(?:Commune|Département|Région) \S/)
    .max(160),
  cahier: z.number().int().min(1).max(20).nullable(),
  /** Full title of the publication, shown to the person who checks the territory. */
  titre: z.string().trim().min(1).max(500),
});

const conseil = z.enum(["DEPARTEMENTAL", "REGIONAL"]);

/**
 * The council of the collectivity sat in public session on that day. Written by the territorial
 * watch (D27): nobody named, nothing of what was said or decided.
 */
const seanceConseil = z.strictObject({ type: z.literal("SEANCE_CONSEIL"), conseil });

/** The council adopted its initial budget for the given year. No amount, no vote count. */
const budgetAdopte = z.strictObject({
  type: z.literal("BUDGET_ADOPTE"),
  conseil,
  exercice: z.number().int().min(2020).max(2100),
});

/**
 * A public meeting a candidate announced on the official site of the campaign (D30). Only a
 * meeting where the candidate is announced in person, never the agenda of a party. `confirme`
 * turns true once a title of the authorised press reported that it took place.
 */
const rendezVousCandidat = z.strictObject({
  type: z.literal("RENDEZ_VOUS_CANDIDAT"),
  /** Name of the candidate as the candidacy writes it. */
  nom,
  forme: z.enum(["REUNION_PUBLIQUE", "MEETING", "DEPLACEMENT"]),
  /** Name of the commune, as the source writes it. */
  lieu: z.string().trim().min(1).max(120),
  confirme: z.boolean(),
  /** The press article that reported the meeting took place. Set with `confirme`. */
  presseUrl: z.url().max(500).optional(),
});

/**
 * An official document of a session of the municipal council, reported by a citizen and
 * published by a person after review (pages « conseil municipal »). The event carries the kind
 * of document only: the date of the event is the date of the session, its source is the document
 * itself. Nothing of what was said or decided, nobody named.
 */
const documentConseilMunicipal = z.strictObject({
  type: z.literal("DOCUMENT_CONSEIL_MUNICIPAL"),
  document: z.enum(CONSEIL_DOCUMENTS),
});

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/**
 * A court annulled a municipal election of the commune (#1662). Entered by a person from the
 * judgment or the prefecture's notice, with that source. The date of the event is the date of the
 * decision. `definitive` is false while an appeal is possible or pending: the page then says the
 * decision is not final, and nothing more. `partielle` is the date of the partial election, once
 * set by the prefecture.
 */
const electionAnnulee = z.strictObject({
  type: z.literal("ELECTION_ANNULEE"),
  electionLabel: resultatElection.shape.electionLabel,
  /** Court as a noun phrase, without article: "Tribunal administratif de Lille". */
  juridiction: nom,
  definitive: z.boolean(),
  partielle: isoDate.nullable(),
});

/**
 * A special delegation appointed by the prefect administers the commune (art. L. 2121-35 of the
 * general code of local authorities), after the election of the council was annulled or the
 * council dissolved. Entered by a person from the prefect's order, with that source. The date of
 * the event is the day the delegation took office. Its president is not an elected mayor: the
 * name is shown as president of the delegation, never as mayor. `partielle` is the date of the
 * new election, once set.
 */
const delegationSpeciale = z.strictObject({
  type: z.literal("DELEGATION_SPECIALE"),
  president: nom.nullable(),
  partielle: isoDate.nullable(),
});

export const territoireEvenementSchema = z.discriminatedUnion("type", [
  seanceConseil,
  budgetAdopte,
  rendezVousCandidat,
  changementMaire,
  changementPresident,
  resultatElection,
  electionMaire,
  electionSenateurs,
  rapportCrc,
  electionAnnulee,
  delegationSpeciale,
  documentConseilMunicipal,
]);

export type TerritoireEvenementPayload = z.infer<typeof territoireEvenementSchema>;
export type TerritoireEvenementType = TerritoireEvenementPayload["type"];

/** Fields of an event of the given type, or null when they do not match its schema. */
export function parseEvenementPayload(
  type: string,
  payload: unknown
): TerritoireEvenementPayload | null {
  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) return null;
  const parsed = territoireEvenementSchema.safeParse({ ...payload, type });
  return parsed.success ? parsed.data : null;
}

/** A source link is shown only when it is a plain https URL. */
export function isEvenementSourceUrl(url: string): boolean {
  try {
    return new URL(url).protocol === "https:";
  } catch {
    return false;
  }
}

const ARTICLE_COLLECTIVITE: Record<string, string> = {
  Commune: "la commune",
  Département: "le département",
  Région: "la région",
};

/** "Département de la Meuse" -> "le département de la Meuse". */
function collectiviteDansLaPhrase(libelle: string): string {
  const [tete = "", ...reste] = libelle.split(" ");
  return [ARTICLE_COLLECTIVITE[tete] ?? tete, ...reste].join(" ");
}

/**
 * Each form with its participle, so that the sentence agrees with the form and never with the
 * person. "Annoncé" says where the announcement is, not that the meeting took place.
 */
export const RENDEZ_VOUS_LABEL = {
  REUNION_PUBLIQUE: {
    nom: "Réunion publique",
    annonce: "réunion publique annoncée sur le site de sa campagne",
    tenu: "réunion publique tenue",
  },
  MEETING: {
    nom: "Meeting",
    annonce: "meeting annoncé sur le site de sa campagne",
    tenu: "meeting tenu",
  },
  DEPLACEMENT: {
    nom: "Déplacement",
    annonce: "déplacement annoncé sur le site de sa campagne",
    tenu: "déplacement effectué",
  },
};

/** Nouns with their article, so that the sentence needs no agreement. */
const DOCUMENT_CONSEIL_PHRASE: Record<ConseilDocument, string> = {
  ORDRE_DU_JOUR: "ordre du jour de la séance",
  LISTE_DELIBERATIONS: "liste des délibérations de la séance",
  PROCES_VERBAL: "procès-verbal de la séance",
  VIDEO: "vidéo de la séance",
};

const CONSEIL_LABEL = { DEPARTEMENTAL: "conseil départemental", REGIONAL: "conseil régional" };

/**
 * The sentence of an event, from its fields alone. Fixed templates, the same for every
 * territory and every person: no adjective, no party, and a wording that depends neither on
 * the gender of the person named nor on the first letter of a name (no elision to get wrong).
 */
export function phraseEvenement(evenement: TerritoireEvenementPayload): string {
  switch (evenement.type) {
    case "CHANGEMENT_MAIRE":
      return evenement.predecesseur
        ? `${evenement.nom} succède à ${evenement.predecesseur} comme maire.`
        : `${evenement.nom} devient maire.`;
    case "CHANGEMENT_PRESIDENT": {
      const conseil = CONSEIL_LABEL[evenement.conseil];
      return evenement.predecesseur
        ? `${evenement.nom} succède à ${evenement.predecesseur} à la présidence du ${conseil}.`
        : `${evenement.nom} prend la présidence du ${conseil}.`;
    }
    case "RESULTAT_ELECTION":
      return `${evenement.electionLabel} : résultats du ${evenement.tour === 1 ? "1er" : "2d"} tour.`;
    case "ELECTION_MAIRE":
      return `Élection du maire par le conseil municipal : ${evenement.nom}.`;
    case "RAPPORT_CRC": {
      const juridiction = getJuridictionFinanciere(evenement.juridictionId);
      const chambre =
        juridiction?.type === "CTC"
          ? `La chambre territoriale des comptes ${juridiction.nom}`
          : `La chambre régionale des comptes ${juridiction?.nom ?? ""}`.trimEnd();
      const objet = evenement.cahier
        ? `le cahier n° ${evenement.cahier} d'un rapport`
        : "un rapport";
      return `${chambre} a publié ${objet} sur ${collectiviteDansLaPhrase(evenement.collectivite)}.`;
    }
    case "RENDEZ_VOUS_CANDIDAT": {
      const label = RENDEZ_VOUS_LABEL[evenement.forme];
      // The place in brackets: no preposition to contract ("au Havre", "aux Sables").
      return `${evenement.nom} : ${evenement.confirme ? label.tenu : label.annonce} (${evenement.lieu}).`;
    }
    case "SEANCE_CONSEIL":
      return `Le ${CONSEIL_LABEL[evenement.conseil]} s'est réuni en séance publique.`;
    case "BUDGET_ADOPTE":
      return `Le ${CONSEIL_LABEL[evenement.conseil]} a adopté son budget primitif ${evenement.exercice}.`;
    case "ELECTION_ANNULEE":
      return `${evenement.electionLabel} : élection annulée (${evenement.juridiction}).`;
    case "DOCUMENT_CONSEIL_MUNICIPAL":
      return `Conseil municipal : ${DOCUMENT_CONSEIL_PHRASE[evenement.document]}.`;
    case "DELEGATION_SPECIALE":
      return "Une délégation spéciale nommée par le préfet administre la commune.";
    case "ELECTION_SENATEURS":
      return `${evenement.electionLabel} : ${
        evenement.sieges === 1 ? "1 siège pourvu" : `${evenement.sieges} sièges pourvus`
      }.`;
  }
}
