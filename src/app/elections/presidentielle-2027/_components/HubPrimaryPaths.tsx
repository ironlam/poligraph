import Link from "next/link";
import {
  ArrowRight,
  Banknote,
  ClipboardList,
  Columns2,
  FileText,
  LayoutGrid,
  Scale,
  Users,
  type LucideIcon,
} from "lucide-react";
import { PoliticianAvatar } from "@/components/politicians/PoliticianAvatar";
import { PARRAINAGES_A_VENIR, parrainagesPath } from "@/config/parrainages";
import type { HubCandidacy } from "@/lib/data/hub";
import { matchesPublishedProposals } from "@/lib/presidentielle/candidacy-filters";
import { PRESIDENTIAL_AFFAIRS_PATH } from "@/lib/presidentielle/affaires-listing";
import { PRESIDENTIAL_DECLARED_AMOUNTS_PATH } from "@/lib/presidentielle/declared-amounts";
import { PRESIDENTIAL_HATVP_DECLARATIONS_PATH } from "@/lib/presidentielle/hatvp-declarations";

const ELECTION_SLUG = "presidentielle-2027";
const BASE_PATH = `/elections/${ELECTION_SLUG}`;

type Path = {
  title: string;
  description: string;
  href: string;
  icon: LucideIcon;
  tile: string;
  showsFaces: boolean;
};

/**
 * Every running candidacy, never a selection: the field arrives sorted by name, and showing only
 * the first faces would promote them. Withdrawn candidacies stay out, they no longer run. Once the
 * official list is published, only the candidates on it run.
 */
function RunningFaces({ candidacies }: { candidacies: HubCandidacy[] }) {
  const officialListPublished = candidacies.some((candidacy) => candidacy.status === "OFFICIAL");
  const running = candidacies.filter((candidacy) =>
    officialListPublished ? candidacy.status === "OFFICIAL" : candidacy.status !== "RETIRE"
  );
  if (running.length === 0) return null;
  return (
    <span className="mt-3 block">
      <span aria-hidden="true" className="flex flex-wrap gap-1">
        {running.map((candidacy) => (
          <PoliticianAvatar
            key={candidacy.id}
            photoUrl={candidacy.photoUrl}
            blobPhotoUrl={candidacy.blobPhotoUrl}
            fullName={candidacy.candidateName}
            size="sm"
            fixedPx={28}
            className="h-7 w-7 text-[10px]"
          />
        ))}
      </span>
      <span className="mt-1.5 block text-[11.5px] text-muted-foreground">
        {officialListPublished
          ? "Candidats officiels, par ordre alphabétique"
          : "Candidatures en cours, par ordre alphabétique"}
      </span>
    </span>
  );
}

// The page exists before the list does: the reader is told it will fill up, and where the
// previous list is, rather than finding the page by chance in February.
const PARRAINAGES_PATH: Path = {
  title: "Suivre les parrainages",
  description: Object.hasOwn(PARRAINAGES_A_VENIR, ELECTION_SLUG)
    ? "Les présentations d'élus s'afficheront ici dès leur publication par le Conseil constitutionnel. En attendant, la liste de 2022."
    : "Les présentations d'élus publiées par le Conseil constitutionnel, par candidat et par département.",
  href: parrainagesPath(ELECTION_SLUG),
  icon: ClipboardList,
  tile: "bg-primary/10 text-primary",
  showsFaces: false,
};

const DECLARED_AMOUNTS_PATH: Path = {
  title: "Voir les montants annoncés",
  description:
    "Les mesures qui citent un montant en euros, candidat par candidat, avec leur source. Sans addition ni classement.",
  href: PRESIDENTIAL_DECLARED_AMOUNTS_PATH,
  icon: Banknote,
  tile: "bg-brand/10 text-brand-on-surface",
  showsFaces: false,
};

const HATVP_DECLARATIONS_PATH: Path = {
  title: "Consulter patrimoine et intérêts",
  description:
    "Les déclarations publiées par la HATVP pour chaque candidature, avec leur lien officiel. Sans montant ni classement.",
  href: PRESIDENTIAL_HATVP_DECLARATIONS_PATH,
  icon: FileText,
  tile: "bg-primary/10 text-primary",
  showsFaces: false,
};

const AFFAIRS_PATH: Path = {
  title: "Consulter les affaires judiciaires",
  description:
    "Les procédures documentées pour les candidats, avec leur stade et leur source. Sans classement.",
  href: PRESIDENTIAL_AFFAIRS_PATH,
  icon: Scale,
  tile: "bg-primary/10 text-primary",
  showsFaces: false,
};

/** The entries the hub navigation has no tab for. */
const SECONDARY_PATHS: Path[] = [
  DECLARED_AMOUNTS_PATH,
  HATVP_DECLARATIONS_PATH,
  AFFAIRS_PATH,
  PARRAINAGES_PATH,
];

function PathCard({ path, candidacies }: { path: Path; candidacies: HubCandidacy[] }) {
  const Icon = path.icon;
  return (
    <Link
      href={path.href}
      prefetch={false}
      className="flex h-full min-h-20 items-start gap-3 rounded-2xl border border-border bg-card p-4 transition-[transform,box-shadow] hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none motion-reduce:hover:translate-y-0"
    >
      <span
        aria-hidden="true"
        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${path.tile}`}
      >
        <Icon className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-display font-bold">{path.title}</span>
        <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">
          {path.description}
        </span>
        {path.showsFaces && <RunningFaces candidacies={candidacies} />}
      </span>
      <ArrowRight aria-hidden="true" className="mt-3 h-5 w-5 shrink-0 text-primary" />
    </Link>
  );
}

/** The presentations entry alone, under the list of candidates where a reader looks for it. */
export function HubParrainagesEntry() {
  return (
    <nav aria-label="Parrainages">
      <PathCard path={PARRAINAGES_PATH} candidacies={[]} />
    </nav>
  );
}

/**
 * The entries without a tab, for the widths where the three other paths are carried by the hub
 * navigation and the full block is hidden: the navigation has no room for more tabs.
 */
export function HubSecondaryPaths() {
  return (
    <nav aria-label="Autres entrées de la présidentielle">
      <ul className="grid gap-3">
        {SECONDARY_PATHS.map((path) => (
          <li key={path.href}>
            <PathCard path={path} candidacies={[]} />
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function HubPrimaryPaths({
  candidacies,
  themeCount,
}: {
  candidacies: HubCandidacy[];
  themeCount: number;
}) {
  const publishedTotal = candidacies.filter((candidacy) =>
    matchesPublishedProposals(candidacy, true)
  ).length;
  const official = candidacies.filter((candidacy) => candidacy.status === "OFFICIAL");
  const officialPublished = official.filter((candidacy) =>
    matchesPublishedProposals(candidacy, true)
  ).length;
  // Once the official list is published, the card counts the candidates on it.
  const candidatesDescription =
    official.length > 0
      ? `${official.length} ${official.length === 1 ? "candidat officiel" : "candidats officiels"}, dont ${officialPublished} avec des propositions publiées.`
      : `${publishedTotal} ${publishedTotal === 1 ? "a déjà" : "ont déjà"} des propositions publiées, sur ${candidacies.length} ${candidacies.length === 1 ? "candidature suivie" : "candidatures suivies"}.`;

  const paths: Path[] = [
    {
      title: "Voir les candidats",
      description: candidatesDescription,
      href: `${BASE_PATH}/candidats`,
      icon: Users,
      tile: "bg-primary/10 text-primary",
      showsFaces: true,
    },
    {
      title: "Explorer les thèmes",
      description: `${themeCount} thèmes pour parcourir les mesures publiées.`,
      href: `${BASE_PATH}/themes`,
      icon: LayoutGrid,
      tile: "bg-brand/10 text-brand-on-surface",
      showsFaces: false,
    },
    {
      title: "Comparer deux candidats",
      description: "Leurs mesures publiées, thème par thème et sans classement.",
      href: `${BASE_PATH}/comparer`,
      icon: Columns2,
      tile: "bg-success text-success-foreground",
      showsFaces: false,
    },
    ...SECONDARY_PATHS,
  ];

  return (
    <nav aria-labelledby="hub-primary-paths-title">
      <h2 id="hub-primary-paths-title" className="font-display text-xl font-bold md:text-2xl">
        Explorer la présidentielle
      </h2>
      <ul className="mt-3 grid gap-3 md:grid-cols-2">
        {paths.map((path) => (
          <li key={path.href}>
            <PathCard path={path} candidacies={candidacies} />
          </li>
        ))}
      </ul>
    </nav>
  );
}
