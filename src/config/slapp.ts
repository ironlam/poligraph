import type { AffairStatus } from "@/generated/prisma";
import { getCertaintyLevel } from "./certainty";

export const SLAPP_CRITERIA = [
  {
    id: "asymmetry",
    label: "Asymétrie de pouvoir",
    description:
      "Plaignant : personne publique, élu, ou entreprise de plus de 50 salariés. Défendeur : citoyen, journaliste, ONG, lanceur d'alerte, ou organisation à but non lucratif.",
    isExternalQualifier: false,
  },
  {
    id: "publicInterest",
    label: "Sujet d'intérêt général",
    description:
      "La parole ou l'acte attaqué porte sur : critique politique, investigation journalistique, alerte sanitaire ou environnementale, exercice de la liberté d'expression publique.",
    isExternalQualifier: false,
  },
  {
    id: "disproportion",
    label: "Disproportion",
    description:
      "Montant des dommages demandés supérieur à 10 fois les dommages réellement subis et démontrés, OU nature/cumul des poursuites manifestement disproportionnés.",
    isExternalQualifier: false,
  },
  {
    id: "outcomeUnfavorable",
    label: "Issue judiciaire défavorable au plaignant",
    description:
      "Débouté, prescription, retrait de plainte, transaction à l'avantage du défendeur, ou rejet en référé liberté. Critère absent quand l'affaire est encore en cours.",
    isExternalQualifier: false,
  },
  {
    id: "externalQualification",
    label: "Qualification externe par tiers identifié",
    description:
      "Obligatoire. Un juge ou un tiers nommé a qualifié la procédure de bâillon, avec une source publique : décision rendue sur le fondement des articles 499-1 à 499-3 du code de procédure civile, de l'article 32-1 du même code ou de l'article 472 du code de procédure pénale, ou prise de position publique d'une organisation nommée (RSF, Article 19, syndicat de journalistes, CASE Coalition). Poligraph ne qualifie jamais lui-même.",
    isExternalQualifier: true,
  },
] as const satisfies readonly {
  id: string;
  label: string;
  description: string;
  isExternalQualifier: boolean;
}[];
export type CriterionState = {
  met: boolean;
  note?: string;
};

export type ExternalQualificationState = CriterionState & {
  source?: string;
  qualifierName?: string;
};

export type QualificationRule = "3of5" | "criterion5_only";

export type SlappCriteriaPayload = {
  asymmetry: CriterionState;
  publicInterest: CriterionState;
  disproportion: CriterionState;
  outcomeUnfavorable: CriterionState;
  externalQualification: ExternalQualificationState;
  qualificationRule: QualificationRule;
};

export const SLAPP_DIRECTIVE_EU = {
  identifier: "2024/1069",
  title:
    "Directive (UE) 2024/1069 sur la protection des personnes qui prennent part au débat public contre les procédures judiciaires manifestement infondées ou abusives",
  url: "https://eur-lex.europa.eu/eli/dir/2024/1069/oj",
  shortName: "Directive anti-SLAPP",
} as const;

/**
 * Décret n° 2026-337 du 30 avril 2026 : procédure accélérée contre les procédures-bâillons
 * (articles 499-1 à 499-3 du code de procédure civile), en vigueur depuis le 7 mai 2026, devant
 * le juge civil seulement. La diffamation poursuivie au pénal (loi du 29 juillet 1881) n'est pas
 * concernée.
 */
export const SLAPP_DECREE_FR = {
  identifier: "2026-337",
  title:
    "Décret n° 2026-337 du 30 avril 2026 relatif à la procédure applicable aux procédures-bâillons",
  url: "https://www.legifrance.gouv.fr/jorf/id/JORFTEXT000054026906",
  inForceFrom: "2026-05-07",
  articles: "articles 499-1 à 499-3 du code de procédure civile",
} as const;

/**
 * Une procédure n'est publiée qu'une fois close : condamnation définitive, ou procédure close
 * sans condamnation (relaxe, acquittement, non-lieu, prescription, classement). Une affaire en
 * cours, jugée en première instance seulement, ou dont l'instruction attend encore son issue
 * (clôturée sans mise en examen), reste hors de la page quoi qu'il arrive.
 */
export function isSlappPublishableStatus(status: AffairStatus): boolean {
  const level = getCertaintyLevel(status);
  return level === "ETABLI" || level === "CLOS_FAVORABLE";
}
