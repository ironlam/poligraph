import type { AmendmentStatus, DossierAliasKind, DossierStatus } from "@/generated/prisma";

export const DOSSIER_STATUS_LABELS: Record<DossierStatus, string> = {
  DEPOSE: "Déposé",
  EN_COMMISSION: "En commission",
  EN_COURS: "En discussion",
  CONSEIL_CONSTITUTIONNEL: "Conseil constitutionnel",
  ADOPTE: "Adopté",
  REJETE: "Rejeté",
  REJETE_NAVETTE: "Rejeté, procédure poursuivie",
  RETIRE: "Retiré",
  CADUQUE: "Caduc",
};

export const DOSSIER_STATUS_COLORS: Record<DossierStatus, string> = {
  DEPOSE:
    "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-900/40 dark:text-amber-300 dark:border-amber-700",
  EN_COMMISSION:
    "bg-violet-100 text-violet-800 border-violet-300 dark:bg-violet-900/40 dark:text-violet-300 dark:border-violet-700",
  EN_COURS:
    "bg-blue-100 text-blue-800 border-blue-300 dark:bg-blue-900/40 dark:text-blue-300 dark:border-blue-700",
  CONSEIL_CONSTITUTIONNEL:
    "bg-purple-100 text-purple-800 border-purple-300 dark:bg-purple-900/40 dark:text-purple-300 dark:border-purple-700",
  ADOPTE:
    "bg-green-100 text-green-800 border-green-300 dark:bg-green-900/40 dark:text-green-300 dark:border-green-700",
  REJETE:
    "bg-red-100 text-red-800 border-red-300 dark:bg-red-900/40 dark:text-red-300 dark:border-red-700",
  REJETE_NAVETTE:
    "bg-orange-100 text-orange-800 border-orange-300 dark:bg-orange-900/40 dark:text-orange-300 dark:border-orange-700",
  RETIRE:
    "bg-gray-100 text-gray-700 border-gray-300 dark:bg-gray-800/40 dark:text-gray-300 dark:border-gray-700",
  CADUQUE:
    "bg-stone-100 text-stone-600 border-stone-300 dark:bg-stone-800/40 dark:text-stone-400 dark:border-stone-700",
};

export const DOSSIER_STATUS_ICONS: Record<DossierStatus, string> = {
  DEPOSE: "📋",
  EN_COMMISSION: "🔍",
  EN_COURS: "🔴",
  CONSEIL_CONSTITUTIONNEL: "⚖️",
  ADOPTE: "✅",
  REJETE: "❌",
  REJETE_NAVETTE: "↩️",
  RETIRE: "⏸️",
  CADUQUE: "🕐",
};

export const DOSSIER_STATUS_DESCRIPTIONS: Record<DossierStatus, string> = {
  DEPOSE: "Texte déposé et renvoyé en commission, mais pas encore examiné.",
  EN_COMMISSION: "Rapport de commission rendu, en attente de passage en séance.",
  EN_COURS: "Texte en discussion active : séance publique, navette ou CMP.",
  CONSEIL_CONSTITUTIONNEL: "Texte soumis au Conseil constitutionnel.",
  ADOPTE: "Texte adopté définitivement par le Parlement, lorsque cette information est disponible.",
  REJETE: "Texte rejeté par le Parlement.",
  REJETE_NAVETTE:
    "Texte rejeté par une assemblée, mais dont la procédure se poursuit (par exemple une loi de finances dont le texte initial est transmis au Sénat).",
  RETIRE: "Texte retiré par son auteur.",
  CADUQUE: "Texte devenu caduc à la fin de la législature précédente.",
};

// Plain-language "where it stands" sentences for dossier cards. Derived solely
// from DossierStatus: never asserts a sub-step (séance, navette, CMP) or an
// outcome (promulgation) that the data does not actually carry.
export const DOSSIER_STATUS_SITUATIONS: Record<DossierStatus, string> = {
  DEPOSE: "Déposé : le texte est enregistré, mais pas forcément encore examiné.",
  EN_COMMISSION: "En commission : le texte est préparé ou examiné avant un éventuel débat public.",
  EN_COURS: "En discussion active : le texte poursuit son parcours parlementaire.",
  CONSEIL_CONSTITUTIONNEL:
    "Au Conseil constitutionnel : le texte fait l'objet d'un contrôle avant promulgation éventuelle.",
  ADOPTE: "Adopté : les données indiquent que le Parlement a terminé l'examen du texte.",
  REJETE: "Rejeté : le texte n'a pas été adopté.",
  REJETE_NAVETTE:
    "Rejeté par une assemblée : le texte n'a pas été adopté à ce stade, mais son parcours parlementaire se poursuit.",
  RETIRE: "Retiré : le texte a été retiré par son auteur ou son initiateur.",
  CADUQUE: "Caduc : le texte n'est plus poursuivi dans la procédure actuelle.",
};

export const AMENDMENT_STATUS_LABELS: Record<AmendmentStatus, string> = {
  DEPOSE: "Déposé",
  ADOPTE: "Adopté",
  REJETE: "Rejeté",
  RETIRE: "Retiré",
  TOMBE: "Tombé",
};

export const AMENDMENT_STATUS_COLORS: Record<AmendmentStatus, string> = {
  DEPOSE: "bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300",
  ADOPTE: "bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300",
  REJETE: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300",
  RETIRE: "bg-gray-100 text-gray-700 dark:bg-gray-800/40 dark:text-gray-300",
  TOMBE: "bg-gray-100 text-gray-600 dark:bg-gray-800/40 dark:text-gray-400",
};

// Legislative categories with colors
export const DOSSIER_CATEGORY_COLORS: Record<string, string> = {
  Budget:
    "bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-900/40 dark:text-emerald-300 dark:border-emerald-700",
  Santé:
    "bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-900/40 dark:text-rose-300 dark:border-rose-700",
  Économie:
    "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-900/40 dark:text-amber-300 dark:border-amber-700",
  Législation:
    "bg-indigo-100 text-indigo-800 border-indigo-300 dark:bg-indigo-900/40 dark:text-indigo-300 dark:border-indigo-700",
  Institutionnel:
    "bg-purple-100 text-purple-800 border-purple-300 dark:bg-purple-900/40 dark:text-purple-300 dark:border-purple-700",
  Constitution:
    "bg-violet-100 text-violet-800 border-violet-300 dark:bg-violet-900/40 dark:text-violet-300 dark:border-violet-700",
  International:
    "bg-cyan-100 text-cyan-800 border-cyan-300 dark:bg-cyan-900/40 dark:text-cyan-300 dark:border-cyan-700",
  Contrôle:
    "bg-orange-100 text-orange-800 border-orange-300 dark:bg-orange-900/40 dark:text-orange-300 dark:border-orange-700",
  Information:
    "bg-sky-100 text-sky-800 border-sky-300 dark:bg-sky-900/40 dark:text-sky-300 dark:border-sky-700",
};

export const DOSSIER_CATEGORY_ICONS: Record<string, string> = {
  Budget: "💰",
  Santé: "🏥",
  Économie: "📊",
  Législation: "📜",
  Institutionnel: "🏛️",
  Constitution: "⚖️",
  International: "🌍",
  Contrôle: "🔍",
  Information: "📋",
};

// ============================================
// TIMELINE CHAMBERS (dossier legislative timeline)
// ============================================
export const TIMELINE_CHAMBER_LABELS: Record<string, string> = {
  AN: "Assemblée nationale",
  SENAT: "Sénat",
  CMP: "Commission mixte paritaire",
  CC: "Conseil constitutionnel",
  GOV: "Gouvernement",
  UNKNOWN: "",
};

/** Kind of a usage name given to a legislative dossier (admin alias editor). */
export const DOSSIER_ALIAS_KIND_LABELS: Record<DossierAliasKind, string> = {
  COMMON: "Courant",
  MEDIA: "Médiatique",
  OFFICIAL_SHORT: "Court officiel",
  HISTORICAL: "Historique",
};
