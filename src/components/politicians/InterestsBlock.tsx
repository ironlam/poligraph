import Link from "next/link";
import type { ReactNode } from "react";
import { Building2, ChevronDown, FileText, MinusCircle } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { ReportLink } from "@/components/feedback/ReportLink";
import { formatDateFrUTC } from "@/lib/utils";
import type { DeclarationDetails } from "@/types/hatvp";
import type { ProfileInterests } from "@/types/interests";

/**
 * « Intérêts déclarés » on a profile: what the person declared to the HATVP, the votes they
 * withdrew from (déports), and the organisations they cite in their own amendments.
 *
 * Facts only, each with its source and date, no score and no link drawn between an interest and a
 * vote. Compact: each part is one line with its count and its first entry; the detail unfolds
 * in a native `<details>`, so it stays in the served HTML for readers and crawlers. About 350 px
 * at 390 px wide with the three parts filled. Shown only when one of the parts has content.
 * A spouse's activity and the collaborators of a declaration are never shown here.
 */

/** Lines of the declaration listed once unfolded; the full declaration sits on the patrimoine tab. */
export const MAX_DECLARED_ITEMS = 3;

const CHAMBER_REGISTER = {
  AN: { label: "Registre de l'Assemblée", url: "https://www.assemblee-nationale.fr/dyn/deports" },
  SENAT: { label: "Registre du Sénat", url: "https://data.senat.fr/registre-des-deports/" },
} as const;

export interface InterestsBlockProps {
  slug: string;
  interests: ProfileInterests | null | undefined;
  /** The latest declaration of interests with structured details, if any. */
  declaration: { year: number | null; hatvpUrl: string | null; details: DeclarationDetails } | null;
}

type Line = { label: string; detail: string };

function declaredLines(details: DeclarationDetails): Line[] {
  const lines: Line[] = [
    ...(details.financialParticipations ?? []).map((p) => ({
      label: p.company,
      detail: "Participation au capital",
    })),
    ...(details.directorships ?? []).map((d) => ({
      label: d.company,
      detail: d.role || "Fonction de direction",
    })),
    ...(details.professionalActivities ?? []).map((a) => ({
      label: a.employer || a.description,
      detail: a.description || "Activité",
    })),
  ];
  return lines.filter((l) => l.label);
}

const LINK = "link-inline inline-flex min-h-11 items-center";

/**
 * One part of the block: a single line with what matters (count, first entry), the detail folded
 * below it. The title is a heading inside the summary, so the outline of the page keeps it.
 */
function Part({
  icon: Icon,
  title,
  essential,
  children,
}: {
  icon: typeof FileText;
  title: string;
  essential: ReactNode;
  children: ReactNode;
}) {
  return (
    <details className="group py-1">
      <summary className="flex min-h-11 cursor-pointer list-none items-start gap-2.5 py-1.5 [&::-webkit-details-marker]:hidden">
        <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <h3 className="text-sm font-bold leading-snug">{title}</h3>
          <span className="line-clamp-1 text-xs break-words text-muted-foreground">
            {essential}
          </span>
        </span>
        <ChevronDown
          aria-hidden="true"
          className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
        />
      </summary>
      <div className="pb-1 pl-6.5">{children}</div>
    </details>
  );
}

function plural(n: number, one: string, many: string): string {
  if (n > 1) return `${n} ${many}`;
  return `${n} ${one}`;
}

function Item({ label, detail }: { label: ReactNode; detail?: ReactNode }) {
  return (
    <li className="py-1.5">
      <p className="text-sm font-medium leading-snug">{label}</p>
      {detail && <p className="text-xs text-muted-foreground">{detail}</p>}
    </li>
  );
}

/** The amendments behind a citation, linked to the AN, then the dossiers they belong to. */
function CitationSources({ org }: { org: ProfileInterests["citedOrganizations"][number] }) {
  const amendments = org.amendments ?? [];
  if (amendments.length === 0 && org.dossiers.length === 0) return null;
  return (
    <>
      {amendments.map((a, i) => (
        <span key={a.url}>
          {i === 0 ? "Amendement " : ", "}
          <a
            href={a.url}
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2"
            aria-label={`Amendement n° ${a.number} sur le site de l'Assemblée (site externe)`}
          >
            n° {a.number}
          </a>
        </span>
      ))}
      {org.dossiers.map((d, i) => (
        <span key={d.slug}>
          {i === 0 ? (amendments.length > 0 ? " · " : "") : ", "}
          <Link
            href={`/parlement/dossiers/${d.slug}`}
            prefetch={false}
            className="underline underline-offset-2"
          >
            {d.title}
          </Link>
        </span>
      ))}
    </>
  );
}

export function InterestsBlock({ slug, interests, declaration }: InterestsBlockProps) {
  const allDeclared = declaration ? declaredLines(declaration.details) : [];
  const declared = allDeclared.slice(0, MAX_DECLARED_ITEMS);
  const declaredMore = allDeclared.length - declared.length;
  const deports = interests?.deports ?? [];
  const cited = interests?.citedOrganizations ?? [];
  const citedMore = interests?.citedOrganizationsMore ?? 0;
  if (declared.length === 0 && deports.length === 0 && cited.length === 0) return null;

  const sources = [
    declared.length > 0 ? "HATVP" : null,
    deports.some((d) => d.chamber === "AN") || cited.length > 0 ? "Assemblée nationale" : null,
    deports.some((d) => d.chamber === "SENAT") ? "Sénat" : null,
  ].filter((s): s is string => Boolean(s));
  const registers = [...new Set(deports.map((d) => d.chamber))];

  const latestDeport = deports[0];
  const firstDeclared = declared[0];
  const citedTotal = cited.length + citedMore;

  return (
    <Card id="interets-declares" className="scroll-mt-24 gap-2 py-5">
      <CardHeader>
        <h2 className="title-card">Intérêts déclarés</h2>
      </CardHeader>
      <CardContent className="space-y-0 divide-y">
        {firstDeclared && declaration && (
          <Part
            icon={FileText}
            title={declaration.year ? `Déclaration HATVP ${declaration.year}` : "Déclaration HATVP"}
            essential={
              allDeclared.length > 1
                ? `${allDeclared.length} intérêts déclarés, dont ${firstDeclared.label}`
                : `1 intérêt déclaré : ${firstDeclared.label}`
            }
          >
            <ul className="divide-y">
              {declared.map((line, i) => (
                <Item key={`${line.label}-${i}`} label={line.label} detail={line.detail} />
              ))}
            </ul>
            <p className="flex flex-wrap gap-x-4 text-sm">
              <Link href={`/politiques/${slug}?tab=patrimoine`} prefetch={false} className={LINK}>
                {declaredMore > 0
                  ? `Toute la déclaration (+${declaredMore})`
                  : "Toute la déclaration"}
              </Link>
              {declaration.hatvpUrl && (
                <a
                  href={declaration.hatvpUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={LINK}
                  aria-label="Lire la déclaration sur hatvp.fr (site externe)"
                >
                  hatvp.fr
                </a>
              )}
            </p>
          </Part>
        )}

        {latestDeport && (
          <Part
            icon={MinusCircle}
            title={plural(deports.length, "déport déclaré", "déports déclarés")}
            essential={`Le ${formatDateFrUTC(latestDeport.declaredOn)} : ${latestDeport.target}`}
          >
            <ul className="divide-y">
              {deports.map((d) => (
                <Item
                  key={`${d.declaredOn}-${d.target}`}
                  label={d.target}
                  detail={[`Déport du ${formatDateFrUTC(d.declaredOn)}`, d.scope, d.instance]
                    .filter(Boolean)
                    .join(" · ")}
                />
              ))}
            </ul>
            <p className="flex flex-wrap gap-x-4 text-sm">
              {registers.map((chamber) => (
                <a
                  key={chamber}
                  href={CHAMBER_REGISTER[chamber].url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={LINK}
                  aria-label={`${CHAMBER_REGISTER[chamber].label}, déports (site externe)`}
                >
                  {CHAMBER_REGISTER[chamber].label}
                </a>
              ))}
            </p>
          </Part>
        )}

        {cited.length > 0 && (
          <Part
            icon={Building2}
            title={plural(citedTotal, "organisation citée", "organisations citées")}
            essential={`Dans ses amendements : ${cited.map((o) => o.name).join(", ")}`}
          >
            <ul className="divide-y">
              {cited.map((o) => (
                <Item
                  key={o.name}
                  label={
                    <>
                      {o.name}
                      <span className="font-normal text-muted-foreground">
                        {" "}
                        · {plural(o.amendmentsCount, "amendement", "amendements")}
                      </span>
                    </>
                  }
                  detail={<CitationSources org={o} />}
                />
              ))}
            </ul>
            {citedMore > 0 && (
              <p className="py-1 text-xs text-muted-foreground">
                Et {plural(citedMore, "autre organisation", "autres organisations")}.
              </p>
            )}
          </Part>
        )}

        <p className="pt-3 text-xs text-muted-foreground">
          {cited.length > 0 &&
            "Citer une organisation dans un amendement est une pratique de transparence, pas la preuve d'une influence. "}
          Sources : {sources.join(", ")}.{" "}
          <Link
            href="/methodologie#interets-declares"
            prefetch={false}
            className="underline underline-offset-2"
          >
            Ce que ces données ne disent pas
          </Link>
          {" · "}
          <ReportLink className="underline underline-offset-2" />
        </p>
      </CardContent>
    </Card>
  );
}
