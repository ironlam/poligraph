import Link from "next/link";
import type { ReactNode } from "react";
import { Building2, FileText, MinusCircle } from "lucide-react";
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
 * vote. Bounded: a few lines per part, the rest behind a link (the patrimoine tab, the register),
 * so the block stays near one phone screen. Shown only when one of the three parts has content.
 * A spouse's activity and the collaborators of a declaration are never shown here.
 */

/**
 * Lines of the declaration shown, all kinds together (participations first); the full declaration
 * sits on the patrimoine tab. Kept low so the block stays near one phone screen (measured at
 * 390 px on 2027-01-02).
 */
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

function SubTitle({ icon: Icon, children }: { icon: typeof FileText; children: string }) {
  return (
    <h3 className="flex items-center gap-2 text-sm font-bold">
      <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      {children}
    </h3>
  );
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

  return (
    <Card id="interets-declares" className="scroll-mt-24">
      <CardHeader>
        <h2 className="title-card">Intérêts déclarés</h2>
      </CardHeader>
      <CardContent className="space-y-4">
        {declared.length > 0 && declaration && (
          <section>
            <SubTitle icon={FileText}>
              {declaration.year
                ? `Déclaré à la HATVP (déclaration ${declaration.year})`
                : "Déclaré à la HATVP"}
            </SubTitle>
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
          </section>
        )}

        {deports.length > 0 && (
          <section>
            <SubTitle icon={MinusCircle}>Déports déclarés</SubTitle>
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
          </section>
        )}

        {cited.length > 0 && (
          <section>
            <SubTitle icon={Building2}>Organisations citées dans ses amendements</SubTitle>
            <ul className="divide-y">
              {cited.map((o) => (
                <Item
                  key={o.name}
                  label={
                    <>
                      {o.name}
                      <span className="font-normal text-muted-foreground">
                        {" "}
                        · {o.amendmentsCount} amendement{o.amendmentsCount > 1 ? "s" : ""}
                      </span>
                    </>
                  }
                  detail={<CitationSources org={o} />}
                />
              ))}
            </ul>
            <p className="mt-1 text-xs text-muted-foreground">
              {citedMore > 0 &&
                `Et ${citedMore} autre${citedMore > 1 ? "s" : ""} organisation${citedMore > 1 ? "s" : ""}. `}
              Cité par l&apos;auteur lui-même : une pratique de transparence, qui ne dit rien
              d&apos;une influence sur le vote.
            </p>
          </section>
        )}

        <p className="border-t pt-3 text-xs text-muted-foreground">
          Sources : {sources.join(", ")}. Données parfois incomplètes.{" "}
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
