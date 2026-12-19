import Link from "next/link";
import { cn } from "@/lib/utils";
import { FileText } from "lucide-react";
import {
  GovernmentMemberCard,
  Lifespan,
  type MemberCardFunction,
} from "@/components/governments/GovernmentMemberCard";
import { RememberReturn } from "@/components/governments/RememberReturn";
import {
  displayTitle,
  entryKind,
  type EntryKind,
  episodeDates,
  formatDay,
  safeExternalUrl,
} from "@/components/governments/format";
import type { PersonGroup } from "@/components/governments/view";
import type {
  ActRef,
  GovernmentEpisode,
  PersonCard,
  PublishedGovernment,
} from "@/lib/governments/mapping";
import type { Change, DateEvidence } from "@/lib/governments/types";

// --- Sources ----------------------------------------------------------------

export function actDetails(act: ActRef): string {
  let text = `signé le ${formatDay(act.signedAt)}`;
  if (act.effectiveAt && act.effectiveAt !== act.signedAt) {
    text += `, effet le ${formatDay(act.effectiveAt)}`;
  }
  if (act.journalPublishedAt) {
    text += `, publié au Journal officiel le ${formatDay(act.journalPublishedAt)}`;
    if (act.journalNumber) text += ` (${act.journalNumber})`;
  }
  return text;
}

export function ActLink({ act, className }: { act: ActRef; className?: string }) {
  const href = safeExternalUrl(act.url);
  if (!href) return <>{act.label}</>;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        "text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary",
        className
      )}
    >
      {act.label}
    </a>
  );
}

function ChangeSource({ change, acts }: { change: Change; acts: Map<string, ActRef> }) {
  const evidence: DateEvidence | null = change.evidence;
  if (evidence === "DATASET") {
    return (
      <>
        Date issue du jeu de données « Historique des gouvernements » (data.gouv) ; acte non vérifié
      </>
    );
  }
  if (evidence === "DERIVED") return <>Date estimée : aucun acte publié ne la fixe</>;
  if (evidence === "ACT" && safeExternalUrl(change.sourceUrl)) {
    const act = acts.get(change.sourceUrl!);
    if (act) {
      return (
        <>
          <ActLink act={act} />, {actDetails(act)}
        </>
      );
    }
    return (
      <a href={change.sourceUrl!} target="_blank" rel="noopener noreferrer" className="link-inline">
        Acte officiel
      </a>
    );
  }
  return null;
}

// --- Changes ----------------------------------------------------------------

type ChangeGroup = { key: string; date: string; act: boolean; changes: Change[] };

/**
 * Changements d'une même date et d'un même acte réunis sous un seul en-tête : la source est
 * citée une fois. Un changement sans acte (jeu de données, date estimée) garde sa propre preuve.
 */
export function groupChanges(rows: Change[]): ChangeGroup[] {
  const groups = new Map<string, ChangeGroup>();
  for (const c of rows) {
    const act = c.evidence === "ACT" && !!safeExternalUrl(c.sourceUrl);
    const key = `${c.date}|${act ? c.sourceUrl : "sans-acte"}`;
    const group = groups.get(key) ?? { key, date: c.date, act, changes: [] };
    group.changes.push(c);
    groups.set(key, group);
  }
  return [...groups.values()];
}

const CHANGE_LABEL: Record<Change["kind"], string> = {
  formation: "Formation",
  entry: "Entrée",
  exit: "Sortie",
  titleChange: "Changement de fonction",
  resignation: "Démission",
  transition: "Transition à clarifier",
};

const ENTRY_LABEL: Record<EntryKind, string> = {
  entry: "Entrée",
  interim: "Intérim",
  newFunction: "Nouvelle fonction",
};

export function changeLabel(
  change: Change,
  byId: Map<string, GovernmentEpisode>,
  people: Record<string, PersonCard>
): string {
  const ep = change.kind === "entry" ? byId.get(change.membershipIds[0] ?? "") : undefined;
  // A hidden person's line stays generic: the label would give away the nature of the function.
  if (!ep || people[ep.politicianId]?.visibility === "hidden") return CHANGE_LABEL[change.kind];
  return ENTRY_LABEL[entryKind(ep, [...byId.values()])];
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} et ${names.at(-1)}`;
}

export function describeChange(
  change: Change,
  gov: PublishedGovernment,
  byId: Map<string, GovernmentEpisode>,
  people: Record<string, PersonCard>
): string {
  const eps = change.membershipIds
    .map((id) => byId.get(id))
    .filter((e): e is GovernmentEpisode => e !== undefined);
  const visibleName = (ep: GovernmentEpisode) => {
    const p = people[ep.politicianId];
    return p && p.visibility !== "hidden" ? p.fullName : null;
  };
  const names = [...new Set(eps.map(visibleName).filter((n): n is string => n !== null))];
  // A line about a hidden person must not give away the function title either.
  const concernsHidden = eps.some((ep) => people[ep.politicianId]?.visibility === "hidden");
  if (concernsHidden && ["entry", "exit", "titleChange"].includes(change.kind)) {
    return "Changement non détaillé.";
  }

  switch (change.kind) {
    case "formation":
      return gov.formedAt && gov.formedAt !== gov.primeMinisterAppointedAt
        ? `Nomination du Premier ministre le ${formatDay(gov.primeMinisterAppointedAt)}, de l'équipe le ${formatDay(change.date)}.`
        : "Nomination de l'équipe gouvernementale.";
    case "entry": {
      const ep = eps[0];
      if (!ep) return "Entrée au gouvernement.";
      const title = displayTitle(ep.title);
      switch (entryKind(ep, [...byId.values()])) {
        case "interim":
          return names[0] ? `${names[0]} assure un intérim : ${title}.` : `Intérim : ${title}.`;
        case "newFunction":
          return names[0]
            ? `${names[0]} prend une nouvelle fonction : ${title}.`
            : `Nouvelle fonction : ${title}.`;
        case "entry":
          return names[0]
            ? `${names[0]} entre au gouvernement : ${title}.`
            : `Entrée au gouvernement : ${title}.`;
      }
    }
    case "exit": {
      const ep = eps[0];
      if (!ep) return "Sortie du gouvernement.";
      return names[0]
        ? `${names[0]} quitte la fonction : ${displayTitle(ep.title)}.`
        : `Fin de la fonction : ${displayTitle(ep.title)}.`;
    }
    case "titleChange": {
      const [before, after] = eps;
      if (!before || !after) return "Changement d'intitulé.";
      const who = names[0] ? `${names[0]} : ` : "";
      return `${who}« ${displayTitle(before.title)} » devient « ${displayTitle(after.title)} ».`;
    }
    case "transition":
      return `Changements du même jour qu'aucun acte ne relie${names.length ? ` (${joinNames(names)})` : ""}. L'ordre n'est pas établi par les sources : ils sont signalés sans heure ni simultanéité supposées.`;
    case "resignation":
      return gov.currentAffairsAttested
        ? "Démission du gouvernement, chargé ensuite des affaires courantes (régime attesté par un acte)."
        : "Démission du gouvernement.";
  }
}

// --- Composition blocks -------------------------------------------------------

export function previousTitle(
  ep: GovernmentEpisode,
  byId: Map<string, GovernmentEpisode>
): string | null {
  const prev = ep.predecessorMembershipId ? byId.get(ep.predecessorMembershipId) : undefined;
  return prev && prev.politicianId === ep.politicianId && prev.title !== ep.title
    ? displayTitle(prev.title)
    : null;
}

export function MemberGrid({
  groups,
  fn,
  returnUrl,
  returnLabel,
}: {
  groups: PersonGroup[];
  fn: (ep: GovernmentEpisode) => MemberCardFunction;
  returnUrl: string;
  returnLabel: string;
}) {
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {groups.map((g) => (
        <GovernmentMemberCard
          key={g.person.id}
          person={g.person}
          functions={g.episodes.map((ep) => fn(ep))}
          startVerified={g.episodes.some((ep) => ep.startEvidence === "ACT")}
          returnUrl={returnUrl}
          returnLabel={returnLabel}
        />
      ))}
    </div>
  );
}

export function ChangeGroupList({
  groups,
  label,
  render,
  acts,
  className,
}: {
  groups: ChangeGroup[];
  label: (c: Change) => string;
  render: (c: Change) => string;
  acts: Map<string, ActRef>;
  className?: string;
}) {
  return (
    <ul className={`divide-y ${className ?? ""}`}>
      {groups.map((g) => (
        <li key={g.key} className="p-4">
          <p className="text-[13px] font-bold">{formatDay(g.date)}</p>
          {g.act && (
            <p className="mt-0.5 flex items-start gap-1.5 text-xs text-muted-foreground">
              <FileText className="mt-px size-3.5 shrink-0" aria-hidden="true" />
              <span>
                <ChangeSource change={g.changes[0]!} acts={acts} />
              </span>
            </p>
          )}
          <ul className="mt-2 space-y-2 text-sm">
            {g.changes.map((c) => (
              <li key={`${c.kind}-${c.membershipIds.join(",")}`}>
                <strong>{label(c)}</strong> · {render(c)}
                {!g.act && (c.evidence === "DATASET" || c.evidence === "DERIVED") && (
                  <span className="mt-0.5 block text-xs text-muted-foreground">
                    <ChangeSource change={c} acts={acts} />
                  </span>
                )}
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}

export function ShortcutLink({
  shortcut,
  href,
  active,
}: {
  shortcut: { date: string; label: string };
  href: string;
  active: boolean;
}) {
  return (
    <Link
      href={`${href}?date=${shortcut.date}`}
      aria-current={active ? "true" : undefined}
      className={
        active
          ? "inline-flex min-h-11 items-center rounded-full bg-primary px-4 text-sm font-bold text-primary-foreground"
          : "inline-flex min-h-11 items-center rounded-full border bg-card px-4 text-sm hover:bg-muted"
      }
    >
      {formatDay(shortcut.date)} · {shortcut.label}
    </Link>
  );
}

export function ParticipantList({
  groups,
  gov,
  returnUrl,
  returnLabel,
}: {
  groups: PersonGroup[];
  gov: PublishedGovernment;
  returnUrl: string;
  returnLabel: string;
}) {
  return (
    <ul className="divide-y">
      {groups.map(({ person, episodes }) => (
        <li
          key={person.id}
          className="flex flex-col gap-1 px-4 py-3 text-sm sm:flex-row sm:justify-between sm:gap-4"
        >
          <span>
            {person.visibility === "published" ? (
              <RememberReturn
                targetSlug={person.slug}
                returnUrl={returnUrl}
                label={returnLabel}
                className="-my-3 inline-block py-3 font-bold link-inline"
              >
                {person.fullName}
              </RememberReturn>
            ) : (
              <>
                <strong>{person.fullName}</strong>
                <Lifespan person={person} />
              </>
            )}{" "}
            · {episodes.map((e) => displayTitle(e.title)).join(" ; ")}
          </span>
          <span className="text-[13px] text-muted-foreground sm:text-right">
            {episodes.map((e) => episodeDates(e, gov)).join(" ; ")}
          </span>
        </li>
      ))}
    </ul>
  );
}
