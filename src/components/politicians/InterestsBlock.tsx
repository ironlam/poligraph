import Link from "next/link";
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
 * vote. Bounded: a few lines per card, the rest behind a link (the patrimoine tab, the register).
 * Shown only when one of the three parts has content. A spouse's activity and the collaborators of
 * a declaration are never shown here.
 */

/** Lines shown per kind of declared interest; the full declaration sits on the patrimoine tab. */
export const MAX_DECLARED_ITEMS_PER_KIND = 3;

const CHAMBER_REGISTER = {
  AN: {
    label: "Registre des déports de l'Assemblée",
    url: "https://www.assemblee-nationale.fr/dyn/deports",
  },
  SENAT: {
    label: "Registre des déports du Sénat",
    url: "https://data.senat.fr/registre-des-deports/",
  },
} as const;

export interface InterestsBlockProps {
  slug: string;
  interests: ProfileInterests | null | undefined;
  /** The latest declaration of interests with structured details, if any. */
  declaration: { year: number | null; hatvpUrl: string | null; details: DeclarationDetails } | null;
}

function declaredLines(details: DeclarationDetails): { label: string; detail: string }[] {
  const lines: { label: string; detail: string }[] = [];
  for (const p of (details.financialParticipations ?? []).slice(0, MAX_DECLARED_ITEMS_PER_KIND)) {
    lines.push({ label: p.company, detail: "Participation au capital" });
  }
  for (const d of (details.directorships ?? []).slice(0, MAX_DECLARED_ITEMS_PER_KIND)) {
    lines.push({ label: d.company, detail: d.role || "Fonction de direction" });
  }
  for (const a of (details.professionalActivities ?? []).slice(0, MAX_DECLARED_ITEMS_PER_KIND)) {
    lines.push({ label: a.employer || a.description, detail: a.description || "Activité" });
  }
  return lines;
}

function SubTitle({ icon: Icon, children }: { icon: typeof FileText; children: string }) {
  return (
    <h3 className="flex items-center gap-2 text-sm font-bold">
      <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      {children}
    </h3>
  );
}

export function InterestsBlock({ slug, interests, declaration }: InterestsBlockProps) {
  const declared = declaration ? declaredLines(declaration.details) : [];
  const deports = interests?.deports ?? [];
  const cited = interests?.citedOrganizations ?? [];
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
      <CardContent className="space-y-6">
        {declared.length > 0 && declaration && (
          <section className="space-y-2">
            <SubTitle icon={FileText}>Déclaré à la HATVP</SubTitle>
            <ul className="divide-y">
              {declared.map((line, i) => (
                <li key={`${line.label}-${i}`} className="py-2">
                  <p className="text-sm font-medium leading-snug">{line.label}</p>
                  <p className="text-xs text-muted-foreground">
                    {line.detail}
                    {declaration.year ? ` · déclaration d'intérêts ${declaration.year}` : ""}
                  </p>
                </li>
              ))}
            </ul>
            <p className="flex flex-wrap gap-x-4 text-sm">
              <Link
                href={`/politiques/${slug}?tab=patrimoine`}
                prefetch={false}
                className="link-inline inline-flex min-h-11 items-center"
              >
                Toute la déclaration
              </Link>
              {declaration.hatvpUrl && (
                <a
                  href={declaration.hatvpUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="link-inline inline-flex min-h-11 items-center"
                  aria-label="Lire la déclaration sur hatvp.fr (site externe)"
                >
                  Lire sur hatvp.fr
                </a>
              )}
            </p>
          </section>
        )}

        {deports.length > 0 && (
          <section className="space-y-2">
            <SubTitle icon={MinusCircle}>S&apos;est retiré d&apos;un vote</SubTitle>
            <ul className="divide-y">
              {deports.map((d) => (
                <li key={`${d.declaredOn}-${d.target}`} className="py-2">
                  <p className="text-sm font-medium leading-snug">{d.target}</p>
                  <p className="text-xs text-muted-foreground">
                    Déport du {formatDateFrUTC(d.declaredOn)}
                    {d.scope ? ` · ${d.scope}` : ""}
                    {d.instance ? ` · ${d.instance}` : ""}
                  </p>
                </li>
              ))}
            </ul>
            <p className="flex flex-wrap gap-x-4 text-sm">
              {registers.map((chamber) => (
                <a
                  key={chamber}
                  href={CHAMBER_REGISTER[chamber].url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="link-inline inline-flex min-h-11 items-center"
                >
                  {CHAMBER_REGISTER[chamber].label}
                </a>
              ))}
            </p>
          </section>
        )}

        {cited.length > 0 && (
          <section className="space-y-2">
            <SubTitle icon={Building2}>Organisations citées dans ses amendements</SubTitle>
            <ul className="divide-y">
              {cited.map((o) => (
                <li key={o.name} className="py-2">
                  <p className="text-sm font-medium leading-snug">
                    {o.name}
                    <span className="font-normal text-muted-foreground">
                      {" "}
                      · {o.amendmentsCount} amendement{o.amendmentsCount > 1 ? "s" : ""}
                    </span>
                  </p>
                  {o.dossiers.length > 0 && (
                    <p className="text-xs text-muted-foreground">
                      {o.dossiers.map((d, i) => (
                        <span key={d.slug}>
                          {i > 0 && ", "}
                          <Link
                            href={`/parlement/dossiers/${d.slug}`}
                            prefetch={false}
                            className="underline underline-offset-2"
                          >
                            {d.title}
                          </Link>
                        </span>
                      ))}
                    </p>
                  )}
                </li>
              ))}
            </ul>
            {(interests?.citedOrganizationsMore ?? 0) > 0 && (
              <p className="text-xs text-muted-foreground">
                Et {interests!.citedOrganizationsMore} autre
                {interests!.citedOrganizationsMore > 1 ? "s" : ""} organisation
                {interests!.citedOrganizationsMore > 1 ? "s" : ""}.
              </p>
            )}
            <p className="text-xs text-muted-foreground">
              L&apos;auteur indique lui-même avoir travaillé ces amendements avec ces organisations
              : une pratique de transparence, qui ne dit rien d&apos;une influence sur le vote.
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
