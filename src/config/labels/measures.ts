import type {
  CandidacyStatus,
  PromiseExtractionStatus,
  PromiseSourceKind,
  VotingResult,
} from "@/types";
import type {
  ChangelogType,
  MeasureAttribution,
  MeasureBudgetEffectNature,
  MeasureBudgetEffectPeriod,
  MeasureExtractionMethod,
  MeasurePrecision,
  MeasureRejectionReason,
  MeasureReviewReadiness,
  MeasureReviewWarning,
  MeasureSourceKind,
  MeasureVoteLinkKind,
  MeasureVoteRelation,
  QualificationKind,
  SimilarityConclusion,
  SourceTier,
} from "@/generated/prisma";
import type { MeasureBadgeTier, PublicationState, VoteRelation } from "@/types/measures";
import type { ModerationAnomalyCode, VisibilityBlocker } from "@/config/measure-moderation";

// ============================================
// MEASURE VOTE RELATION (VoteRelationBadge, spec §9.2)
// ============================================

// Two axes, one label each, per the nine states of deriveVoteRelation(). The position axis is short and
// null when there is nothing to assert. The basis axis is always present.
export const VOTE_RELATION_POSITION_LABELS: Record<VoteRelation, string | null> = {
  FAVORABLE_SAME_OBJECT: "Pour",
  DEFAVORABLE_SAME_OBJECT: "Contre",
  ABSTENTION_SAME_OBJECT: "Abstention",
  ABSENCE_SAME_OBJECT: "Absence",
  DIFFERENT_POSITIONS: "Positions différentes",
  BROADER_TEXT: null,
  NOT_RECHECKED_SINCE_REFORMULATION: null,
  NO_VOTE_IN_SCOPE: null,
  SEARCH_NOT_DONE: null,
};

// Each basis names its own subject, parliamentary votes, and says where the verification stands in
// words a reader meets nowhere else on the page. The previous wording was written from the inside:
// "périmètre non examiné" and "périmètre examiné sans résultat" name an editorial workflow, not a
// fact about the measure, and they read as a qualification of the sentence rather than as the
// state of our work. "Périmètre" also carried the whole
// distinction between the two while being the one word in the pair a reader cannot resolve from the
// page. The two search states now share a prefix and differ only in their tail, "à vérifier" against
// "vérifié", which is also the verb the sourced detail already uses ("vérifié le ..."). What that
// verification is, and that it is ongoing, is stated once by the legend above the comparison rather
// than crammed into a label repeated under every measure. The nine states are unchanged; only what
// they say is.
export const VOTE_RELATION_BASIS_LABELS: Record<VoteRelation, string> = {
  FAVORABLE_SAME_OBJECT: "Vote sur le même objet",
  DEFAVORABLE_SAME_OBJECT: "Vote sur le même objet",
  ABSTENTION_SAME_OBJECT: "Vote sur le même objet",
  ABSENCE_SAME_OBJECT: "Vote sur le même objet",
  DIFFERENT_POSITIONS: "Plusieurs votes sur le même objet",
  BROADER_TEXT: "Vote sur un texte plus large",
  NOT_RECHECKED_SINCE_REFORMULATION: "Mesure reformulée depuis, vote à revérifier",
  NO_VOTE_IN_SCOPE: "Vote au Parlement vérifié, aucun scrutin proche",
  SEARCH_NOT_DONE: "Vote au Parlement à vérifier",
};

// Which weight of `MeasureBadge` each state gets. The tier encodes importance, not category: a
// recorded position is the strongest fact the page states, a vote found on a broader text is a
// finding, and the last three describe where our own verification stands and appear under nearly
// every measure, so they take the quietest form the family has.
export const VOTE_RELATION_BADGE_TIER: Record<VoteRelation, MeasureBadgeTier> = {
  FAVORABLE_SAME_OBJECT: "verdict",
  DEFAVORABLE_SAME_OBJECT: "verdict",
  ABSTENTION_SAME_OBJECT: "verdict",
  ABSENCE_SAME_OBJECT: "verdict",
  DIFFERENT_POSITIONS: "verdict",
  BROADER_TEXT: "qualification",
  NOT_RECHECKED_SINCE_REFORMULATION: "verification",
  NO_VOTE_IN_SCOPE: "verification",
  SEARCH_NOT_DONE: "verification",
};

// Solid fill, white text. Hex values are the AA-verified variants of spec §9.2 (ratios >= 4,5:1 on white
// text): #3d7a4e (5,13), #9e5454 (5,45), #6b7078 (4,98). Read only for the states that carry a position
// pill; empty for the others, which take their form from VOTE_RELATION_BADGE_TIER instead.
export const VOTE_RELATION_PILL_CLASS: Record<VoteRelation, string> = {
  FAVORABLE_SAME_OBJECT: "bg-[#3d7a4e] text-white",
  DEFAVORABLE_SAME_OBJECT: "bg-[#9e5454] text-white",
  ABSTENTION_SAME_OBJECT: "bg-[#6b7078] text-white",
  ABSENCE_SAME_OBJECT: "bg-[#6b7078] text-white",
  DIFFERENT_POSITIONS: "bg-[#6b7078] text-white",
  BROADER_TEXT: "",
  NOT_RECHECKED_SINCE_REFORMULATION: "",
  NO_VOTE_IN_SCOPE: "",
  SEARCH_NOT_DONE: "",
};

// The reviewer-recorded relation of the candidate to the measure on an identified scrutin (raw
// MeasureVoteRelation, spec §5.8), for the admin attachment screen. ABSENCE means "an existing scrutin
// on the same object, in which the person did not take part": it is a relation on a chosen scrutin,
// never "no scrutin found". That other case is a MeasureVoteLinkKind (NO_VOTE_IDENTIFIED), not a relation.
export const MEASURE_VOTE_RELATION_LABELS: Record<MeasureVoteRelation, string> = {
  FAVORABLE: "Favorable à la mesure",
  DEFAVORABLE: "Défavorable à la mesure",
  ABSTENTION: "Abstention",
  ABSENCE: "Absent(e) au scrutin",
};

// The object relationship between a scrutin and the measure (MeasureVoteLinkKind, spec §5.8).
export const MEASURE_VOTE_LINK_KIND_LABELS: Record<MeasureVoteLinkKind, string> = {
  SAME_OBJECT: "Scrutin sur le même objet que la mesure",
  BROADER_TEXT: "Scrutin sur un texte plus large contenant la mesure",
  NO_VOTE_IDENTIFIED: "Aucun scrutin pertinent trouvé dans le périmètre",
};

export const VOTING_RESULT_LABELS: Record<VotingResult, string> = {
  ADOPTED: "Adopté",
  REJECTED: "Rejeté",
};

export const VOTING_RESULT_COLORS: Record<VotingResult, string> = {
  ADOPTED: "bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300",
  REJECTED: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300",
};

// ============================================
// PROMISES (Tracker promesses 2027)
// ============================================

export const PROMISE_SOURCE_KIND_LABELS: Record<PromiseSourceKind, string> = {
  DISCOURS_AN: "Discours Assemblée nationale",
  DISCOURS_SENAT: "Discours Sénat",
  INTERVIEW_PRESSE: "Interview presse",
  ARTICLE_PRESSE: "Article presse",
  PROPOSITION_LOI: "Proposition de loi",
  PROGRAMME_PARTI: "Programme de parti",
  DECLARATION_PUBLIQUE: "Déclaration publique",
  AUTRE: "Autre",
};

export const PROMISE_EXTRACTION_STATUS_LABELS: Record<PromiseExtractionStatus, string> = {
  EXTRACTED: "Extraite (non revue)",
  PUBLISHED: "Publiée",
  REJECTED: "Rejetée",
  NEEDS_REVIEW: "À retraiter",
};

// Candidacy status. Political announcements and institutional qualification stay distinct so a
// rumour or announcement is never rendered as an official candidacy.
export const CANDIDACY_STATUS_LABELS: Record<CandidacyStatus, string> = {
  OFFICIAL: "Candidature officielle",
  DECLARE: "Candidature annoncée",
  PRESSENTI: "Personnalité pressentie",
  ENVISAGE: "Personnalité évoquée",
  RETIRE: "Candidature retirée",
};

/**
 * Citizen-facing explanations for the candidacy status axis. The political announcement and
 * the administrative validation of a presidential candidacy remain separate signals.
 */
export const CANDIDACY_STATUS_DESCRIPTIONS: Record<CandidacyStatus, string> = {
  OFFICIAL:
    "La candidature figure dans la liste officielle établie après le contrôle institutionnel prévu pour cette élection.",
  DECLARE:
    "La personne a annoncé elle-même sa candidature dans une source vérifiable. Ce statut ne signifie pas encore que sa candidature est officiellement enregistrée pour le scrutin.",
  PRESSENTI:
    "Des sources crédibles rapportent une intention de candidature, sans annonce publique établie par la personne.",
  ENVISAGE:
    "La personne est citée comme une candidature possible, sans intention suffisamment établie.",
  RETIRE: "La personne avait annoncé sa candidature, puis a annoncé son retrait ou a été écartée.",
};

/**
 * The same statuses, without the noun, for the merged status + programme badge.
 *
 * The badge reads "Annoncée · 19 mesures" in a 230px column: repeating "Candidature" in a list
 * whose column is titled "Candidature" would cost a third of the width to say nothing. The
 * adjectives agree with "candidature", so the short form states no gender for the person, which
 * is the same reason `candidacyRoleLabel` has a neutral branch.
 */
export const CANDIDACY_STATUS_SHORT_LABELS: Record<CandidacyStatus, string> = {
  OFFICIAL: "Officielle",
  DECLARE: "Annoncée",
  PRESSENTI: "Pressentie",
  ENVISAGE: "Évoquée",
  RETIRE: "Retirée",
};

/**
 * The candidacy notice's title is a ROLE, so it agrees in gender with `civility`.
 *
 * Not routed through `feminizePartyRole`: that helper is a closed replacement table over four party
 * role labels and "Candidat" is not one of them. Extending it would make it a general feminiser it
 * was never designed to be.
 *
 * The third branch is the one the mockup does not cover. `Politician.civility` is null on 5 of the
 * 25 sourced presidential candidacies, and falling back to the masculine would state a gender the
 * database does not hold, on a real person's fiche. The neutral form agrees with "candidature", a
 * feminine noun, and says nothing about the person, which is what the notice already does in its
 * withdrawn state.
 */
export function candidacyRoleLabel(civility: string | null | undefined): string {
  if (civility === "Mme") return "Candidate à la présidentielle";
  if (civility === "M.") return "Candidat à la présidentielle";
  return "Candidature à la présidentielle";
}

/**
 * Title of the notice for a candidacy the press mentions and nobody declared.
 *
 * Same three branches and the same reason: "Cité" is a past participle that agrees with the person,
 * so the mockup's single wording would print "Cité" on a woman's fiche. The neutral branch drops the
 * participle rather than guessing.
 */
export function candidacyPossibleLabel(civility: string | null | undefined): string {
  if (civility === "Mme") return "Citée parmi les candidatures possibles";
  if (civility === "M.") return "Cité parmi les candidatures possibles";
  return "Parmi les candidatures possibles";
}

// ---------------------------------------------------------------------------
// Mesures : le modèle éditorial versionné du hub présidentielle (lot 1 et 2).
// ---------------------------------------------------------------------------

export const MEASURE_ATTRIBUTION_LABELS: Record<MeasureAttribution, string> = {
  PERSONAL: "Formulée personnellement",
  PARTY_PROGRAM: "Reprise du programme du parti",
};

// What a measure's wording announces for public accounts. « annoncée » in every label: the amount
// is the candidate's, Poligraph estimates nothing.
export const MEASURE_BUDGET_EFFECT_NATURE_LABELS: Record<MeasureBudgetEffectNature, string> = {
  DEPENSE_NOUVELLE: "Dépense annoncée",
  ECONOMIE: "Économie annoncée",
  RECETTE_NOUVELLE: "Recette annoncée",
  BAISSE_DE_RECETTE: "Baisse de recettes annoncée",
  MONTANT_DE_REFERENCE: "Montant de référence",
};

/** One line each, for the reviewer who chooses and for the reader who wonders what a label covers. */
export const MEASURE_BUDGET_EFFECT_NATURE_DESCRIPTIONS: Record<MeasureBudgetEffectNature, string> =
  {
    DEPENSE_NOUVELLE: "La mesure ajoute une dépense publique : investissement, aide, recrutement.",
    ECONOMIE: "La mesure réduit une dépense publique.",
    RECETTE_NOUVELLE: "La mesure crée ou augmente un impôt, une taxe ou une cotisation.",
    BAISSE_DE_RECETTE: "La mesure supprime ou réduit un impôt, une taxe ou une cotisation.",
    MONTANT_DE_REFERENCE:
      "Le montant est un seuil, un salaire, un prix ou une amende, et non une somme pour les comptes publics.",
  };

/** Singular and plural, lower case, for a tally written inside a sentence. */
export const MEASURE_BUDGET_EFFECT_NATURE_COUNT_LABELS: Record<
  MeasureBudgetEffectNature,
  readonly [string, string]
> = {
  DEPENSE_NOUVELLE: ["dépense annoncée", "dépenses annoncées"],
  ECONOMIE: ["économie annoncée", "économies annoncées"],
  RECETTE_NOUVELLE: ["recette annoncée", "recettes annoncées"],
  BAISSE_DE_RECETTE: ["baisse de recettes annoncée", "baisses de recettes annoncées"],
  MONTANT_DE_REFERENCE: ["montant de référence", "montants de référence"],
};

export const MEASURE_BUDGET_EFFECT_PERIOD_LABELS: Record<MeasureBudgetEffectPeriod, string> = {
  PAR_AN: "par an",
  CUMULE: "sur plusieurs années",
  NON_PRECISEE: "durée non précisée",
};

export const MEASURE_PRECISION_LABELS: Record<MeasurePrecision, string> = {
  CHIFFREE: "Objectif quantifié",
  OBJECTIF_SANS_CHIFFRE: "Objectif non quantifié",
};

// Deliberately NOT a green/amber pair. A traffic light reads as a verdict, and a measure carrying a
// figure is not a better measure than one stating an objective: it is a different kind of statement,
// and grading it would be the ranking this site does not do. Same neutral slate as the vote
// relations that state no position, distinguished by weight rather than by hue.
export const MEASURE_EXTRACTION_METHOD_LABELS: Record<MeasureExtractionMethod, string> = {
  MANUAL: "Saisie manuelle",
  AI_ASSISTED: "Assistée par IA",
  IMPORTED: "Importée",
};

export const MEASURE_REVIEW_READINESS_LABELS: Record<MeasureReviewReadiness, string> = {
  READY_FOR_REVIEW: "Prête pour revue technique",
  REVIEW_WITH_WARNING: "Revue avec attention requise",
};

export const MEASURE_REVIEW_WARNING_LABELS: Record<MeasureReviewWarning, string> = {
  POSSIBLE_DIAGNOSIS_AS_ACTION: "Possible diagnostic transformé en action",
  POSSIBLE_EXISTING_POLICY: "Possible politique existante",
  ATTRIBUTION_UNCERTAIN: "Attribution discursive incertaine",
  POSSIBLE_DUPLICATE: "Doublon possible",
  OBJECTIVE_VS_MEASURE_UNCERTAIN: "Classification mesure ou objectif incertaine",
  WORDING_NEEDS_REVIEW: "Formulation à revoir",
  EVIDENCE_SCOPE_WEAK: "Périmètre de preuve à examiner",
  MODEL_LOW_CONFIDENCE: "Confiance du modèle moyenne ou faible",
};

export const MEASURE_REJECTION_REASON_LABELS: Record<MeasureRejectionReason, string> = {
  NOT_A_PROPOSAL: "Pas une proposition",
  DIAGNOSIS_ONLY: "Diagnostic seul",
  THIRD_PARTY: "Proposition d'un tiers",
  EXISTING_POLICY: "Politique existante",
  HISTORICAL: "Élément historique",
  DUPLICATE: "Doublon",
  INSUFFICIENT_EVIDENCE: "Preuve insuffisante",
  BAD_WORDING: "Formulation inadéquate",
  OTHER: "Autre",
};

export const MEASURE_SOURCE_KIND_LABELS: Record<MeasureSourceKind, string> = {
  PROGRAMME_PARTI: "Programme de parti",
  PROGRAMME_CANDIDAT: "Programme de candidature",
  PROPOSITIONS_CANDIDAT: "Propositions de candidature",
  DISCOURS_CAMPAGNE: "Discours de campagne",
  DEBAT_TELEVISE: "Débat télévisé",
  DISCOURS_AN: "Discours à l'Assemblée nationale",
  DISCOURS_SENAT: "Discours au Sénat",
  INTERVIEW_PRESSE: "Interview de presse",
  ARTICLE_PRESSE: "Article de presse",
  PROPOSITION_LOI: "Proposition de loi",
};

export const SOURCE_TIER_LABELS: Record<SourceTier, string> = {
  PRIMARY: "Source primaire",
  SECONDARY: "Source secondaire",
};

// Les quatre qualificatifs opposables. Leurs définitions complètes, avec leur cas limite,
// vivent dans docs/editorial/qualifications-mesures.md.
export const QUALIFICATION_KIND_LABELS: Record<QualificationKind, string> = {
  FINANCEMENT_NON_PRECISE: "Financement non précisé",
  DEJA_TENTEE: "Déjà tentée",
  CALENDRIER_PRECISE: "Calendrier précisé",
  PERIMETRE_INCERTAIN: "Périmètre incertain",
};

// L'étape du cycle éditorial, dérivée. Distincte de PUBLICATION_STATUS_LABELS, qui nomme la
// colonne : une mesure peut être déclarée PUBLISHED sans être visible du public.
export const PUBLICATION_STATE_LABELS: Record<PublicationState, string> = {
  EMPTY: "Sans révision",
  DRAFT: "Brouillon",
  REVIEWED: "Relue",
  PUBLISHED: "Publiée",
  DEPUBLISHED: "Dépubliée",
};

// Le vocabulaire est celui de measures:audit. Chaque libellé dit ce qui est cassé, pas
// seulement qu'il y a un problème : un relecteur doit pouvoir agir.
export const MODERATION_ANOMALY_LABELS: Record<ModerationAnomalyCode, string> = {
  published_revision_foreign: "La révision publiée n'appartient pas à cette mesure",
  published_revision_unreviewed: "La révision publiée n'a pas été relue",
  published_revision_unpublished: "La révision pointée n'a jamais été publiée",
  published_revision_superseded: "La révision publiée a été remplacée",
  published_revision_without_source: "La révision publiée n'a plus aucune source",
  published_revision_discarded: "La révision publiée a été abandonnée",
  published_without_revision: "Statut publié sans aucune révision désignée",
  depublished_without_reason: "Dépubliée sans motif enregistré",
  multiple_published_revisions: "Deux révisions publiées et non remplacées",
  orphan_active_draft: "Un brouillon actif qu'aucun pointeur ne désigne",
  latest_revision_foreign: "Le pointeur de brouillon désigne une autre mesure",
  latest_revision_discarded: "Le pointeur de brouillon désigne un brouillon abandonné",
  withdrawn_without_source: "Retrait sans source : ni URL ni libellé",
  withdrawal_source_without_date: "Source de retrait sans date de retrait",
};

// Pourquoi le public ne voit pas une mesure. Distinct des anomalies : une dépublication est
// une raison sans être un défaut de données.
export const VISIBILITY_BLOCKER_LABELS: Record<VisibilityBlocker, string> = {
  status_not_published: "La mesure n'est pas au statut publié",
  no_published_pointer: "Aucune révision n'est désignée comme publiée",
  pointer_not_found: "La révision désignée est introuvable",
  revision_unreviewed: "La révision désignée n'a pas été relue",
  revision_never_published: "La révision désignée n'a jamais été publiée",
  revision_superseded: "La révision désignée a été remplacée",
  revision_discarded: "La révision désignée a été abandonnée",
  revision_without_source: "La révision désignée n'a aucune source",
};

export const SIMILARITY_CONCLUSION_LABELS: Record<SimilarityConclusion, string> = {
  NO_EQUIVALENT_FOUND: "Aucun équivalent trouvé",
  EQUIVALENT_FOUND: "Équivalent trouvé",
  INCONCLUSIVE: "Non concluant",
};

export const CHANGELOG_TYPE_LABELS: Record<ChangelogType, string> = {
  NOUVEAUTE: "Nouveauté",
  AMELIORATION: "Amélioration",
  CORRECTION: "Correction",
  DONNEES: "Données",
  API: "API",
};

/**
 * Function of the person who presides a parliamentary group. A role, so it agrees with `civility`;
 * when the base holds none, the noun names the function without stating a gender for the person
 * (same reasoning as `candidacyRoleLabel`).
 */
export function groupPresidencyLabel(civility: string | null | undefined): string {
  if (civility === "Mme") return "Présidente du groupe";
  if (civility === "M.") return "Président du groupe";
  return "Présidence du groupe";
}
