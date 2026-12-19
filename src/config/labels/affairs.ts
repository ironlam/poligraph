import type {
  AffairCategory,
  AffairEventType,
  AffairSeverity,
  AffairStatus,
  EventOutcome,
  EventSourceKind,
  Involvement,
  JurisdictionOrder,
} from "@/types";

/**
 * Ordre de juridiction, libellé pour la modération.
 *
 * Le libellé dit la conséquence, pas seulement le nom : un modérateur qui pose
 * FINANCIER doit savoir que l'affaire ne sera comptée dans aucun total public (nombre d'élus
 * condamnés, d'élus mis en cause, totaux par parti).
 */
export const JURISDICTION_ORDER_LABELS: Record<JurisdictionOrder, string> = {
  PENAL: "Pénal",
  FINANCIER: "Financier (Cour des comptes) : non pénal, jamais compté dans les totaux",
  ADMINISTRATIF: "Administratif : non pénal, jamais compté dans les totaux",
  CIVIL: "Civil, prud'homal ou commercial : non pénal, jamais compté dans les totaux",
};

/**
 * Libellé de statut d'une affaire selon l'ordre de juridiction. Hors du pénal, le mot
 * « condamnation » se lirait comme une condamnation pénale : on parle de décision.
 */
const NON_PENAL_STATUS_LABELS: Partial<Record<AffairStatus, string>> = {
  CONDAMNATION_PREMIERE_INSTANCE: "Décision de première instance",
  CONDAMNATION_EN_APPEL: "Décision rendue en appel",
  POURVOI_EN_CASSATION: "Décision non définitive, pourvoi en cassation en cours",
  CONDAMNATION_DEFINITIVE: "Décision définitive",
};

const NON_PENAL_STATUS_DESCRIPTIONS: Partial<Record<AffairStatus, string>> = {
  CONDAMNATION_PREMIERE_INSTANCE:
    "Une juridiction non pénale a rendu sa décision, mais un recours est encore possible. Ce n'est pas une condamnation pénale.",
  CONDAMNATION_EN_APPEL:
    "Une juridiction non pénale a statué en appel. Un pourvoi a pu être formé : aucun registre public ne permet de le savoir. Ce n'est pas une condamnation pénale.",
  POURVOI_EN_CASSATION:
    "Une juridiction non pénale a statué en appel, et un pourvoi a été formé. Ce n'est pas une condamnation pénale.",
  CONDAMNATION_DEFINITIVE:
    "Une juridiction non pénale a rendu une décision définitive. Ce n'est pas une condamnation pénale.",
};

export function getAffairStatusDescription(
  status: AffairStatus,
  jurisdictionOrder: JurisdictionOrder = "PENAL"
): string {
  if (jurisdictionOrder !== "PENAL") {
    const description = NON_PENAL_STATUS_DESCRIPTIONS[status];
    if (description) return description;
  }
  return AFFAIR_STATUS_DESCRIPTIONS[status];
}

export function getAffairStatusLabel(
  status: AffairStatus,
  jurisdictionOrder: JurisdictionOrder = "PENAL"
): string {
  if (jurisdictionOrder !== "PENAL") {
    const label = NON_PENAL_STATUS_LABELS[status];
    if (label) return label;
  }
  return AFFAIR_STATUS_LABELS[status];
}

export const AFFAIR_STATUS_LABELS: Record<AffairStatus, string> = {
  PLAINTE_DEPOSEE: "Plainte déposée",
  SIGNALEMENT_PARQUET: "Signalement au parquet",
  ENQUETE_PRELIMINAIRE: "Enquête préliminaire",
  INSTRUCTION: "Instruction en cours",
  INSTRUCTION_CLOTUREE_SANS_MISE_EN_EXAMEN: "Instruction clôturée, sans mise en examen",
  MISE_EN_EXAMEN: "Mise en examen",
  RENVOI_TRIBUNAL: "Renvoi devant le tribunal",
  PROCES_EN_COURS: "Procès en cours",
  CONDAMNATION_PREMIERE_INSTANCE: "Condamnation (1ère instance)",
  APPEL_EN_COURS: "Appel en cours",
  CONDAMNATION_EN_APPEL: "Condamnation en appel",
  POURVOI_EN_CASSATION: "Condamnation non définitive, pourvoi en cassation en cours",
  CONDAMNATION_DEFINITIVE: "Condamnation définitive",
  RELAXE: "Relaxe",
  ACQUITTEMENT: "Acquittement",
  NON_LIEU: "Non-lieu",
  PRESCRIPTION: "Action publique éteinte par prescription",
  CLASSEMENT_SANS_SUITE: "Classement sans suite",
};

export const AFFAIR_STATUS_COLORS: Record<AffairStatus, string> = {
  PLAINTE_DEPOSEE: "bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-300",
  SIGNALEMENT_PARQUET: "bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-300",
  ENQUETE_PRELIMINAIRE: "bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-300",
  INSTRUCTION: "bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-300",
  INSTRUCTION_CLOTUREE_SANS_MISE_EN_EXAMEN:
    "bg-slate-100 text-slate-800 dark:bg-slate-800/50 dark:text-slate-300",
  MISE_EN_EXAMEN: "bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300",
  RENVOI_TRIBUNAL: "bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300",
  PROCES_EN_COURS: "bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300",
  CONDAMNATION_PREMIERE_INSTANCE: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300",
  APPEL_EN_COURS: "bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300",
  // Same shade as POURVOI_EN_CASSATION: convicted on appeal, not final.
  CONDAMNATION_EN_APPEL: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300",
  // Same shade as a first-instance conviction: two courts have convicted, but the
  // decision is not final, so it must not read as heavily as CONDAMNATION_DEFINITIVE.
  POURVOI_EN_CASSATION: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300",
  CONDAMNATION_DEFINITIVE: "bg-red-200 text-red-900 dark:bg-red-900/50 dark:text-red-200",
  RELAXE: "bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300",
  ACQUITTEMENT: "bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300",
  NON_LIEU: "bg-gray-100 text-gray-800 dark:bg-gray-800/40 dark:text-gray-300",
  PRESCRIPTION: "bg-gray-100 text-gray-800 dark:bg-gray-800/40 dark:text-gray-300",
  CLASSEMENT_SANS_SUITE: "bg-gray-100 text-gray-800 dark:bg-gray-800/40 dark:text-gray-300",
};

export const AFFAIR_STATUS_DESCRIPTIONS: Record<AffairStatus, string> = {
  PLAINTE_DEPOSEE: "Une plainte a été déposée. Aucune enquête n'est connue à ce stade.",
  SIGNALEMENT_PARQUET:
    "Un signalement a été transmis au parquet. Aucune enquête n'est connue à ce stade.",
  ENQUETE_PRELIMINAIRE:
    "Le parquet a ordonné une enquête pour vérifier les faits. Aucune mise en cause formelle.",
  INSTRUCTION:
    "Un juge d'instruction mène des investigations approfondies pour établir les responsabilités.",
  INSTRUCTION_CLOTUREE_SANS_MISE_EN_EXAMEN:
    "L'instruction est terminée sans qu'aucune mise en examen ait été prononcée. Le parquet doit encore rendre ses réquisitions et aucune ordonnance n'a été rendue.",
  MISE_EN_EXAMEN:
    "Le juge considère qu'il existe des indices graves contre la personne. Ce n'est pas une condamnation.",
  RENVOI_TRIBUNAL: "Le juge a considéré les charges suffisantes pour un procès devant le tribunal.",
  PROCES_EN_COURS: "L'affaire est actuellement jugée devant un tribunal.",
  CONDAMNATION_PREMIERE_INSTANCE:
    "Le tribunal a prononcé une condamnation, mais un appel est encore possible.",
  APPEL_EN_COURS: "La décision du tribunal est contestée devant la cour d'appel.",
  CONDAMNATION_EN_APPEL:
    "La cour d'appel a condamné. Un pourvoi en cassation a pu être formé : aucun registre public ne permet de le savoir. En l'absence de pourvoi, la condamnation est définitive.",
  POURVOI_EN_CASSATION:
    "La cour d'appel a condamné, et un pourvoi en cassation a été formé. La condamnation n'est pas définitive : la Cour de cassation peut encore l'annuler.",
  CONDAMNATION_DEFINITIVE:
    "Toutes les voies de recours sont épuisées. La condamnation est définitive.",
  RELAXE: "Le tribunal correctionnel a déclaré la personne non coupable.",
  ACQUITTEMENT: "La cour d'assises a déclaré la personne non coupable.",
  NON_LIEU: "Le juge d'instruction a conclu que les charges étaient insuffisantes pour un procès.",
  PRESCRIPTION:
    "La prescription clôt la procédure sans condamnation, mais ne constitue pas une décision sur le fond.",
  CLASSEMENT_SANS_SUITE: "Le procureur a décidé de ne pas poursuivre l'affaire.",
};

// Indicates if presumption of innocence reminder is needed
export const AFFAIR_STATUS_NEEDS_PRESUMPTION: Record<AffairStatus, boolean> = {
  PLAINTE_DEPOSEE: true,
  SIGNALEMENT_PARQUET: true,
  ENQUETE_PRELIMINAIRE: true,
  INSTRUCTION: true,
  INSTRUCTION_CLOTUREE_SANS_MISE_EN_EXAMEN: true,
  MISE_EN_EXAMEN: true,
  RENVOI_TRIBUNAL: true,
  PROCES_EN_COURS: true,
  CONDAMNATION_PREMIERE_INSTANCE: true, // Can still appeal
  APPEL_EN_COURS: true,
  CONDAMNATION_EN_APPEL: true, // Cassation appeal still possible
  POURVOI_EN_CASSATION: true, // Cassation can still quash the conviction
  CONDAMNATION_DEFINITIVE: false,
  RELAXE: false,
  ACQUITTEMENT: false,
  NON_LIEU: false,
  PRESCRIPTION: false,
  CLASSEMENT_SANS_SUITE: false,
};

export const AFFAIR_CATEGORY_LABELS: Record<AffairCategory, string> = {
  CORRUPTION: "Corruption",
  CORRUPTION_PASSIVE: "Corruption passive",
  TRAFIC_INFLUENCE: "Trafic d'influence",
  PRISE_ILLEGALE_INTERETS: "Prise illégale d'intérêts",
  FAVORITISME: "Favoritisme",
  DETOURNEMENT_FONDS_PUBLICS: "Détournement de fonds publics",
  FRAUDE_FISCALE: "Fraude fiscale",
  BLANCHIMENT: "Blanchiment",
  ABUS_BIENS_SOCIAUX: "Abus de biens sociaux",
  ABUS_CONFIANCE: "Abus de confiance",
  EMPLOI_FICTIF: "Emploi fictif",
  FINANCEMENT_ILLEGAL_CAMPAGNE: "Financement illégal de campagne",
  FINANCEMENT_ILLEGAL_PARTI: "Financement illégal de parti",
  HARCELEMENT_MORAL: "Harcèlement moral",
  HARCELEMENT_SEXUEL: "Harcèlement sexuel",
  AGRESSION_SEXUELLE: "Agression sexuelle",
  VIOLENCE: "Violence",
  MENACE: "Menace",
  DIFFAMATION: "Diffamation",
  INJURE: "Injure",
  INCITATION_HAINE: "Incitation à la haine",
  FAUX_ET_USAGE_FAUX: "Faux et usage de faux",
  RECEL: "Recel",
  CONFLIT_INTERETS: "Conflit d'intérêts",
  AUTRE: "Autre",
};

// Involvement labels (politician's role in the affair)
export const INVOLVEMENT_LABELS: Record<Involvement, string> = {
  DIRECT: "Mis en cause",
  INDIRECT: "Témoin/Secondaire",
  MENTIONED_ONLY: "Mentionné",
  VICTIM: "Victime",
  PLAINTIFF: "Plaignant",
};

// Affair severity (Sapin II inspired gravity scale)
export const AFFAIR_SEVERITY_LABELS: Record<AffairSeverity, string> = {
  CRITIQUE: "Critique",
  GRAVE: "Grave",
  SIGNIFICATIF: "Significatif",
};

export const INVOLVEMENT_COLORS: Record<Involvement, string> = {
  DIRECT:
    "bg-red-100 text-red-800 border-red-300 dark:bg-red-900/40 dark:text-red-300 dark:border-red-700",
  INDIRECT:
    "bg-orange-100 text-orange-800 border-orange-300 dark:bg-orange-900/40 dark:text-orange-300 dark:border-orange-700",
  MENTIONED_ONLY:
    "bg-gray-100 text-gray-800 border-gray-300 dark:bg-gray-800/40 dark:text-gray-300 dark:border-gray-700",
  VICTIM:
    "bg-blue-100 text-blue-800 border-blue-300 dark:bg-blue-900/40 dark:text-blue-300 dark:border-blue-700",
  PLAINTIFF:
    "bg-indigo-100 text-indigo-800 border-indigo-300 dark:bg-indigo-900/40 dark:text-indigo-300 dark:border-indigo-700",
};

// Involvement filter groups for /affaires page
export type InvolvementGroup = "mise-en-cause" | "victime" | "mentionne";

export const INVOLVEMENT_GROUP_VALUES: Record<InvolvementGroup, Involvement[]> = {
  "mise-en-cause": ["DIRECT", "INDIRECT"],
  victime: ["VICTIM", "PLAINTIFF"],
  mentionne: ["MENTIONED_ONLY"],
};

// Super-categories for grouping
export type AffairSuperCategory = "PROBITE" | "FINANCES" | "PERSONNES" | "EXPRESSION" | "AUTRE";

export const AFFAIR_SUPER_CATEGORY_LABELS: Record<AffairSuperCategory, string> = {
  PROBITE: "Atteintes à la probité",
  FINANCES: "Infractions financières",
  PERSONNES: "Atteintes aux personnes",
  EXPRESSION: "Infractions d'expression",
  AUTRE: "Autres infractions",
};

export const AFFAIR_SUPER_CATEGORY_DESCRIPTIONS: Record<AffairSuperCategory, string> = {
  PROBITE: "Corruption, détournement de fonds, emplois fictifs, prise illégale d'intérêts",
  FINANCES: "Fraude fiscale, blanchiment, abus de biens sociaux",
  PERSONNES: "Harcèlement, agressions, violences",
  EXPRESSION: "Diffamation, injure, incitation à la haine",
  AUTRE: "Autres types d'infractions",
};

export const AFFAIR_SUPER_CATEGORY_COLORS: Record<AffairSuperCategory, string> = {
  PROBITE:
    "bg-purple-100 text-purple-800 border-purple-300 dark:bg-purple-900/40 dark:text-purple-300 dark:border-purple-700",
  FINANCES:
    "bg-blue-100 text-blue-800 border-blue-300 dark:bg-blue-900/40 dark:text-blue-300 dark:border-blue-700",
  PERSONNES:
    "bg-red-100 text-red-800 border-red-300 dark:bg-red-900/40 dark:text-red-300 dark:border-red-700",
  EXPRESSION:
    "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-900/40 dark:text-amber-300 dark:border-amber-700",
  AUTRE:
    "bg-gray-100 text-gray-800 border-gray-300 dark:bg-gray-800/40 dark:text-gray-300 dark:border-gray-700",
};

// Map categories to super-categories
export const CATEGORY_TO_SUPER: Record<AffairCategory, AffairSuperCategory> = {
  CORRUPTION: "PROBITE",
  CORRUPTION_PASSIVE: "PROBITE",
  TRAFIC_INFLUENCE: "PROBITE",
  PRISE_ILLEGALE_INTERETS: "PROBITE",
  FAVORITISME: "PROBITE",
  DETOURNEMENT_FONDS_PUBLICS: "PROBITE",
  EMPLOI_FICTIF: "PROBITE",
  CONFLIT_INTERETS: "PROBITE",
  FINANCEMENT_ILLEGAL_CAMPAGNE: "FINANCES",
  FINANCEMENT_ILLEGAL_PARTI: "FINANCES",
  FRAUDE_FISCALE: "FINANCES",
  BLANCHIMENT: "FINANCES",
  ABUS_BIENS_SOCIAUX: "FINANCES",
  ABUS_CONFIANCE: "FINANCES",
  RECEL: "FINANCES",
  HARCELEMENT_MORAL: "PERSONNES",
  HARCELEMENT_SEXUEL: "PERSONNES",
  AGRESSION_SEXUELLE: "PERSONNES",
  VIOLENCE: "PERSONNES",
  MENACE: "PERSONNES",
  DIFFAMATION: "EXPRESSION",
  INJURE: "EXPRESSION",
  INCITATION_HAINE: "EXPRESSION",
  FAUX_ET_USAGE_FAUX: "AUTRE",
  AUTRE: "AUTRE",
};

// Get categories for a super-category
export function getCategoriesForSuper(superCat: AffairSuperCategory): AffairCategory[] {
  return Object.entries(CATEGORY_TO_SUPER)
    .filter(([, sc]) => sc === superCat)
    .map(([cat]) => cat as AffairCategory);
}

// ─── Affair Severity (internal classification, used by admin/moderation) ─────

// Default severity per category (before isRelatedToMandate promotion)
const CATEGORY_DEFAULT_SEVERITY: Record<AffairCategory, AffairSeverity> = {
  // CRITIQUE — Probity violations (by definition linked to mandate)
  CORRUPTION: "CRITIQUE",
  CORRUPTION_PASSIVE: "CRITIQUE",
  TRAFIC_INFLUENCE: "CRITIQUE",
  PRISE_ILLEGALE_INTERETS: "CRITIQUE",
  FAVORITISME: "CRITIQUE",
  DETOURNEMENT_FONDS_PUBLICS: "CRITIQUE",
  EMPLOI_FICTIF: "CRITIQUE",
  FINANCEMENT_ILLEGAL_CAMPAGNE: "CRITIQUE",
  FINANCEMENT_ILLEGAL_PARTI: "CRITIQUE",
  INCITATION_HAINE: "CRITIQUE",
  // GRAVE — Serious infractions
  AGRESSION_SEXUELLE: "GRAVE",
  HARCELEMENT_SEXUEL: "GRAVE",
  HARCELEMENT_MORAL: "GRAVE",
  FRAUDE_FISCALE: "GRAVE",
  BLANCHIMENT: "GRAVE",
  ABUS_BIENS_SOCIAUX: "GRAVE",
  ABUS_CONFIANCE: "GRAVE",
  FAUX_ET_USAGE_FAUX: "GRAVE",
  RECEL: "GRAVE",
  CONFLIT_INTERETS: "GRAVE",
  MENACE: "GRAVE",
  // SIGNIFICATIF — Common law infractions
  VIOLENCE: "SIGNIFICATIF",
  DIFFAMATION: "SIGNIFICATIF",
  INJURE: "SIGNIFICATIF",
  AUTRE: "SIGNIFICATIF",
};

// Categories inherently related to mandate (isRelatedToMandate forced true)
const INHERENTLY_MANDATE_CATEGORIES: Set<AffairCategory> = new Set([
  "CORRUPTION",
  "CORRUPTION_PASSIVE",
  "TRAFIC_INFLUENCE",
  "PRISE_ILLEGALE_INTERETS",
  "FAVORITISME",
  "DETOURNEMENT_FONDS_PUBLICS",
  "EMPLOI_FICTIF",
  "FINANCEMENT_ILLEGAL_CAMPAGNE",
  "FINANCEMENT_ILLEGAL_PARTI",
  "INCITATION_HAINE",
]);

const SEVERITY_ORDER: AffairSeverity[] = ["CRITIQUE", "GRAVE", "SIGNIFICATIF"];

/**
 * Compute affair severity from category and mandate relation.
 * Single source of truth — called on every affair creation/update.
 */
export function computeSeverity(
  category: AffairCategory,
  isRelatedToMandate: boolean
): AffairSeverity {
  const base = CATEGORY_DEFAULT_SEVERITY[category] || "SIGNIFICATIF";
  if (!isRelatedToMandate) return base;
  // Promote by one tier
  const idx = SEVERITY_ORDER.indexOf(base);
  return idx > 0 ? SEVERITY_ORDER[idx - 1]! : base;
}

/**
 * Returns true if a category is inherently linked to the mandate.
 * For these categories, isRelatedToMandate should always be true.
 */
export function isInherentlyMandateCategory(category: AffairCategory): boolean {
  return INHERENTLY_MANDATE_CATEGORIES.has(category);
}

// Affair event type labels (chronology)
export const AFFAIR_EVENT_TYPE_LABELS: Record<AffairEventType, string> = {
  FAITS: "Faits",
  REVELATION: "Révélation médiatique",
  PLAINTE: "Dépôt de plainte",
  ENQUETE_PRELIMINAIRE: "Enquête préliminaire",
  INFORMATION_JUDICIAIRE: "Information judiciaire",
  PERQUISITION: "Perquisition",
  GARDE_A_VUE: "Garde à vue",
  MISE_EN_EXAMEN: "Mise en examen",
  CONTROLE_JUDICIAIRE: "Contrôle judiciaire",
  DETENTION_PROVISOIRE: "Détention provisoire",
  RENVOI_TRIBUNAL: "Renvoi devant le tribunal",
  PROCES: "Procès",
  REQUISITOIRE: "Réquisitions du parquet",
  JUGEMENT: "Jugement",
  APPEL: "Appel interjeté",
  PROCES_APPEL: "Procès en appel",
  ARRET_APPEL: "Arrêt de la cour d'appel",
  POURVOI_CASSATION: "Pourvoi en cassation",
  ARRET_CASSATION: "Arrêt de la Cour de cassation",
  RELAXE: "Relaxe",
  ACQUITTEMENT: "Acquittement",
  CONDAMNATION: "Condamnation",
  PRESCRIPTION: "Prescription",
  NON_LIEU: "Non-lieu",
  AUTRE: "Autre événement",
  TEMOIN_ASSISTE: "Placement sous le statut de témoin assisté",
  CLASSEMENT_SANS_SUITE: "Classement sans suite",
  CONVOCATION_TRIBUNAL: "Citation ou convocation devant le tribunal",
  COMPARUTION_IMMEDIATE: "Comparution immédiate",
  CRPC: "Comparution sur reconnaissance préalable de culpabilité",
  RENVOI_AUDIENCE: "Report d'audience",
  DECISION_DEFINITIVE: "Décision devenue définitive",
};

export const EVENT_OUTCOME_LABELS: Record<EventOutcome, string> = {
  CONDAMNATION: "Condamnation",
  RELAXE: "Relaxe",
  RELAXE_PARTIELLE: "Relaxe partielle",
  ACQUITTEMENT: "Acquittement",
  CASSATION_RENVOI: "Cassation avec renvoi",
  CASSATION_SANS_RENVOI: "Cassation sans renvoi",
  REJET_POURVOI: "Pourvoi rejeté",
  AUTRE: "Autre issue",
};

export const EVENT_SOURCE_KIND_LABELS: Record<EventSourceKind, string> = {
  OFFICIAL: "Source officielle",
  PRESS: "Presse",
};

// Types kept for historical events; new events carry the verdict in `outcome`
export const LEGACY_EVENT_TYPES: readonly AffairEventType[] = [
  "CONDAMNATION",
  "RELAXE",
  "ACQUITTEMENT",
];
