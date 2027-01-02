import Link from "next/link";
import { Building2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getDossierDeclaredInterests } from "@/lib/data/dossier-interests";
import type { DossierDeclaredInterests, DossierDeclaredOrganization } from "@/types/interests";

/**
 * Organisations that declared to the HATVP an action on this text. Rendered on the server, every
 * name in the HTML, the first ones open and the rest folded, so the section costs one screen on a
 * phone whatever the number. Nothing when the directory names none.
 */

/** Names shown before the fold. */
export const OPEN_ORGANIZATIONS = 6;

function Row({ org }: { org: DossierDeclaredOrganization }) {
  return (
    <li className="flex items-baseline justify-between gap-3 py-1.5">
      <a
        href={org.hatvpUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="min-w-0 text-sm underline decoration-link/40 underline-offset-2 hover:decoration-link"
      >
        {org.name}
      </a>
      <span className="shrink-0 text-xs text-muted-foreground">
        {org.activitiesCount} action{org.activitiesCount > 1 ? "s" : ""}
      </span>
    </li>
  );
}

export async function DeclaredInterestsSection({ dossierId }: { dossierId: string }) {
  const data = await getDossierDeclaredInterests(dossierId);
  return data ? <DeclaredInterestsView data={data} /> : null;
}

export function DeclaredInterestsView({ data }: { data: DossierDeclaredInterests }) {
  const total = data.organizations.length + data.more;
  const open = data.organizations.slice(0, OPEN_ORGANIZATIONS);
  const folded = data.organizations.slice(OPEN_ORGANIZATIONS);

  return (
    <Card id="interets-declares" className="mb-8 scroll-mt-24">
      <CardHeader>
        <CardTitle className="text-lg flex items-center gap-2">
          <Building2 className="h-5 w-5" aria-hidden="true" />
          Organisations qui ont déclaré agir sur ce texte ({total})
        </CardTitle>
        <p className="text-xs text-muted-foreground">
          Déclarations au répertoire de la HATVP. Elles ne disent pas quels élus ont été rencontrés.{" "}
          <Link
            href="/methodologie#interets-declares"
            prefetch={false}
            className="underline underline-offset-2"
          >
            Méthode
          </Link>
        </p>
      </CardHeader>
      <CardContent>
        <ul className="divide-y">
          {open.map((org) => (
            <Row key={org.hatvpUrl} org={org} />
          ))}
        </ul>
        {folded.length > 0 && (
          <details className="mt-2">
            <summary className="flex min-h-11 cursor-pointer items-center text-sm font-bold text-link">
              Voir les {folded.length} autres
            </summary>
            <ul className="divide-y">
              {folded.map((org) => (
                <Row key={org.hatvpUrl} org={org} />
              ))}
            </ul>
          </details>
        )}
        {data.more > 0 && (
          <p className="mt-2 text-xs text-muted-foreground">
            Et {data.more} autres, à retrouver sur{" "}
            <a
              href="https://www.hatvp.fr/le-repertoire/"
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-2"
            >
              le répertoire de la HATVP
            </a>
            .
          </p>
        )}
      </CardContent>
    </Card>
  );
}
