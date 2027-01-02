import type { LucideIcon } from "lucide-react";
import {
  Activity,
  BarChart3,
  Building2,
  CalendarClock,
  CheckSquare,
  CopyCheck,
  FolderTree,
  FileCheck2,
  FileText,
  HeartPulse,
  Inbox,
  Landmark,
  History,
  LayoutDashboard,
  ListChecks,
  Newspaper,
  RefreshCw,
  Scale,
  ScrollText,
  Settings,
  ShieldCheck,
  ShieldX,
  Share2,
  ToggleLeft,
  Users,
  Vote,
  Crown,
  Fingerprint,
} from "lucide-react";

export type AdminNavigationGroupId = "todo" | "content" | "quality" | "operations";

export type AdminCounterKey =
  | "drafts.affairs"
  | "moderation.proposalsPending"
  | "moderation.proposalsConflict"
  | "moderation.reviewsPending"
  | "candidacies.publicationPending"
  | "matching.duplicatesPending"
  | "operations.failedPipelines"
  | "operations.failedSyncs";

export interface AdminNavigationEntry {
  id: string;
  href: string;
  label: string;
  description: string;
  group: AdminNavigationGroupId;
  icon: LucideIcon;
  counterKey?: AdminCounterKey;
  aliases?: readonly string[];
  breadcrumb?: string;
  query?: Readonly<Record<string, string>>;
}

export interface AdminNavigationGroup {
  id: AdminNavigationGroupId;
  label: string;
  description: string;
  items: readonly AdminNavigationEntry[];
}

const entries: readonly AdminNavigationEntry[] = [
  {
    id: "dashboard",
    href: "/admin",
    label: "À traiter",
    description: "Les files qui demandent une décision humaine.",
    group: "todo",
    icon: LayoutDashboard,
    breadcrumb: "À traiter maintenant",
  },
  {
    id: "politicians",
    href: "/admin/politiques",
    label: "Personnalités politiques",
    description: "Profils, mandats et données biographiques.",
    group: "content",
    icon: Users,
  },
  {
    id: "parties",
    href: "/admin/partis",
    label: "Partis",
    description: "Partis politiques et rattachements.",
    group: "content",
    icon: Building2,
  },
  {
    id: "affairs",
    href: "/admin/affaires",
    label: "Affaires",
    description: "Affaires judiciaires et publication.",
    group: "content",
    icon: Scale,
    counterKey: "drafts.affairs",
    aliases: ["/admin/affaires/[id]"],
  },
  {
    id: "press",
    href: "/admin/presse",
    label: "Presse et articles",
    description: "Articles de presse et mentions détectées.",
    group: "content",
    icon: Newspaper,
  },
  {
    id: "legislative-files",
    href: "/admin/dossiers",
    label: "Dossiers législatifs",
    description: "Dossiers et textes parlementaires.",
    group: "content",
    icon: FileText,
  },
  {
    id: "measures",
    href: "/admin/mesures",
    label: "Mesures et programmes",
    description: "Mesures, programmes et engagements.",
    group: "content",
    icon: ListChecks,
  },
  {
    id: "candidates",
    href: "/admin/candidats",
    label: "Candidatures",
    description: "Candidatures et comparaisons.",
    group: "content",
    icon: CheckSquare,
    counterKey: "candidacies.publicationPending",
  },
  {
    id: "mayors",
    href: "/admin/maires",
    label: "Maires",
    description: "Données municipales.",
    group: "content",
    icon: Crown,
  },
  {
    id: "territorial-decisions",
    href: "/admin/territoires/decisions",
    label: "Décisions territoriales",
    description: "Décisions des conseils du pilote Territoires.",
    group: "content",
    icon: Landmark,
  },
  {
    id: "territory-figures",
    href: "/admin/territoires/reperes",
    label: "Le territoire en chiffres",
    description: "Lots importés : relecture et publication.",
    group: "content",
    icon: Landmark,
  },
  {
    id: "audit-reports",
    href: "/admin/territoires/rapports-crc",
    label: "Rapports des chambres des comptes",
    description: "Notices en brouillon : territoire, publication, rejet.",
    group: "content",
    icon: Landmark,
  },
  {
    id: "territory-watch",
    href: "/admin/territoires/veille",
    label: "Veille des territoires",
    description: "Brouillons de la veille : source, territoire, publication, rejet.",
    group: "content",
    icon: Landmark,
  },
  {
    id: "council-reports",
    href: "/admin/territoires/conseils",
    label: "Conseils municipaux",
    description: "Documents de séance signalés par des visiteurs : publication, rejet.",
    group: "content",
    icon: Landmark,
  },
  {
    id: "town-halls",
    href: "/admin/territoires/mairies",
    label: "Mairies",
    description: "Maire en fonction et élection annulée, saisis avec leur acte.",
    group: "content",
    icon: Landmark,
  },
  {
    id: "candidate-meetings",
    href: "/admin/territoires/rendez-vous",
    label: "Rendez-vous des candidats",
    description: "Réunions publiques annoncées par les campagnes : saisie, publication, rejet.",
    group: "content",
    icon: Landmark,
  },
  {
    id: "factchecks",
    href: "/admin/factchecks",
    label: "Fact-checks",
    description: "Fact-checks issus de sources autorisées.",
    group: "content",
    icon: ShieldCheck,
  },
  {
    id: "social",
    href: "/admin/social",
    label: "Social",
    description: "Sources et publications sociales.",
    group: "content",
    icon: Share2,
  },
  {
    id: "promises",
    href: "/admin/promises",
    label: "Promesses",
    description: "Promesses de campagne à vérifier.",
    group: "content",
    icon: FileCheck2,
  },
  {
    id: "changelog",
    href: "/admin/changelog",
    label: "Journal des évolutions",
    description: "Entrées du changelog public, en brouillon jusqu'à leur publication.",
    group: "content",
    icon: ScrollText,
  },
  {
    id: "retours",
    href: "/admin/retours",
    label: "Retours visiteurs",
    description: "Signalements et avis reçus par le formulaire.",
    group: "content",
    icon: Inbox,
  },
  {
    id: "newsletter",
    href: "/admin/newsletter",
    label: "Newsletter",
    description: "Éditions de la newsletter.",
    group: "content",
    icon: Newspaper,
  },
  {
    id: "articles-affairs",
    href: "/admin/liaisons/articles-affaires",
    label: "Articles ↔ affaires",
    description: "Stock d’articles à examiner par lots, sans urgence implicite.",
    group: "quality",
    icon: FileCheck2,
  },
  {
    id: "affairs-politicians",
    href: "/admin/liaisons/affaires-personnalites",
    label: "Affaires ↔ personnalités",
    description: "Registre des rapprochements à reprendre lors d’une revue ciblée.",
    group: "quality",
    icon: Fingerprint,
    aliases: ["/admin/affair-matching/review"],
  },
  {
    id: "affairs-decisions",
    href: "/admin/affaires?filter=no-ecli",
    label: "Affaires ↔ décisions judiciaires",
    description: "Propositions issues des références judiciaires.",
    group: "quality",
    icon: Scale,
  },
  {
    id: "proposals",
    href: "/admin/affaires/propositions",
    label: "Propositions",
    description: "Modifications à examiner avant application.",
    group: "quality",
    icon: Activity,
    counterKey: "moderation.proposalsPending",
  },
  {
    id: "affair-deadlines",
    href: "/admin/affaires/echeances",
    label: "Échéances",
    description: "Affaires publiées dont la situation est à vérifier.",
    group: "quality",
    icon: CalendarClock,
  },
  {
    id: "affair-cases",
    href: "/admin/affaires/dossiers",
    label: "Dossiers communs",
    description: "Affaires de plusieurs personnes nées d’une même procédure.",
    group: "quality",
    icon: FolderTree,
  },
  {
    id: "duplicates",
    href: "/admin/affaires/doublons",
    label: "Doublons",
    description: "Paires d’affaires à comparer et trancher.",
    group: "quality",
    icon: CopyCheck,
    counterKey: "matching.duplicatesPending",
  },
  {
    id: "scrutin-titles",
    href: "/admin/policy-titles",
    label: "Titres de scrutins",
    description: "Titres et liaisons des scrutins.",
    group: "quality",
    icon: Vote,
  },
  {
    id: "cited-organizations",
    href: "/admin/organisations",
    label: "Organisations citées",
    description: "Noms cités dans les amendements, à rattacher ou rejeter avant publication.",
    group: "quality",
    icon: Building2,
  },
  {
    id: "press-rejections",
    href: "/admin/press/rejections",
    label: "Rejets presse",
    description: "Journal des rejets de l’analyse presse, sans action systématique.",
    group: "quality",
    icon: ShieldX,
  },
  {
    id: "matching-dashboard",
    href: "/admin/affair-matching/dashboard",
    label: "Activité des liaisons",
    description: "Suivi agrégé du registre de liaison.",
    group: "quality",
    icon: BarChart3,
  },
  {
    id: "pipelines",
    href: "/admin/pipelines",
    label: "Pipelines",
    description: "Santé et échecs des pipelines.",
    group: "operations",
    icon: HeartPulse,
    counterKey: "operations.failedPipelines",
  },
  {
    id: "syncs",
    href: "/admin/syncs",
    label: "Synchronisations",
    description: "Exécutions et échecs de synchronisation.",
    group: "operations",
    icon: RefreshCw,
    counterKey: "operations.failedSyncs",
  },
  {
    id: "audit",
    href: "/admin/audit",
    label: "Journal d’audit",
    description: "Historique des actions administratives.",
    group: "operations",
    icon: History,
    aliases: ["/admin/audit/bio-quality"],
  },
  {
    id: "feature-toggles",
    href: "/admin/feature-toggles",
    label: "Fonctionnalités expérimentales",
    description: "Activation contrôlée des fonctionnalités en test.",
    group: "operations",
    icon: ToggleLeft,
  },
  {
    id: "settings",
    href: "/admin/parametres",
    label: "Paramètres",
    description: "Configuration de l’administration.",
    group: "operations",
    icon: Settings,
  },
];

export const ADMIN_NAVIGATION_GROUPS: readonly AdminNavigationGroup[] = [
  {
    id: "todo",
    label: "À traiter",
    description: "Files de travail",
    items: entries.filter((e) => e.group === "todo"),
  },
  {
    id: "content",
    label: "Contenus",
    description: "Production éditoriale",
    items: entries.filter((e) => e.group === "content"),
  },
  {
    id: "quality",
    label: "Qualité et liaisons",
    description: "Contrôles et rapprochements",
    items: entries.filter((e) => e.group === "quality"),
  },
  {
    id: "operations",
    label: "Opérations",
    description: "Santé et administration",
    items: entries.filter((e) => e.group === "operations"),
  },
];

export const ADMIN_NAVIGATION = entries;

function pathMatches(pathname: string, base: string): boolean {
  return pathname === base || pathname.startsWith(`${base}/`);
}

export function isAdminNavigationActive(pathname: string, entry: AdminNavigationEntry): boolean {
  const route = entry.href.split("?")[0] ?? "/admin";
  if (route === "/admin") return pathname === "/admin";
  if (entry.id === "affairs") {
    return (
      pathMatches(pathname, route) &&
      ![
        "/admin/affaires/propositions",
        "/admin/affaires/doublons",
        "/admin/affaires/dossiers",
        "/admin/affaires/echeances",
        "/admin/affaires/nouveau",
      ].some((excluded) => pathMatches(pathname, excluded))
    );
  }
  return (
    pathMatches(pathname, route) ||
    (entry.aliases ?? []).some((alias) => pathMatches(pathname, alias))
  );
}

/** Longest route wins; a query string does not make an entry more specific. */
export function findAdminNavigationEntry(pathname: string): AdminNavigationEntry | undefined {
  const routeLength = (entry: AdminNavigationEntry) => (entry.href.split("?")[0] ?? "").length;
  return [...ADMIN_NAVIGATION]
    .filter((entry) => isAdminNavigationActive(pathname, entry))
    .sort((a, b) => routeLength(b) - routeLength(a))[0];
}

export function getCounterValue(
  counters: Record<string, number>,
  key: AdminCounterKey | undefined
): number | undefined {
  return key ? (counters[key] ?? 0) : undefined;
}
