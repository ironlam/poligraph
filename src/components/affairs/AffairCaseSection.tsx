import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { INVOLVEMENT_COLORS, INVOLVEMENT_LABELS } from "@/config/labels";
import { isPublicAffairCase } from "@/lib/seo/affair-case-robots";
import type { Involvement } from "@/generated/prisma";

export interface AffairCaseMember {
  id: string;
  slug: string;
  title: string;
  involvement: Involvement;
  politician: { fullName: string };
}

/**
 * « Dans le même dossier » (#1479, lot 3): the other published fiches born of the same
 * procedure. Only the involvement of each person is shown, never their status: a
 * person's situation reads on their own fiche, not by association (RGPD art. 10).
 *
 * `members` must already be limited to published fiches of public politicians; the
 * current fiche is filtered out here.
 */
export function AffairCaseSection({
  title,
  slug,
  members,
  currentAffairId,
}: {
  title: string;
  slug: string;
  members: AffairCaseMember[];
  currentAffairId: string;
}) {
  // The target uses this same public-fiche gate; never link an unavailable dossier.
  const href = isPublicAffairCase(members.length) ? `/affaires/dossiers/${slug}` : null;
  const others = members.filter((m) => m.id !== currentAffairId);
  if (others.length === 0) return null;

  return (
    <Card aria-labelledby="meme-dossier">
      <CardHeader>
        <h2 id="meme-dossier" className="text-lg font-semibold">
          Dans le même dossier
        </h2>
        <p className="text-sm text-muted-foreground">
          {href ? (
            <Link
              href={href}
              prefetch={false}
              className="inline-flex min-h-11 items-center hover:underline"
            >
              {title}
            </Link>
          ) : (
            title
          )}
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        {href && (
          <Link
            href={href}
            prefetch={false}
            className="inline-flex min-h-11 items-center text-primary hover:underline"
          >
            Voir le dossier ({members.length} fiches)
          </Link>
        )}
        <ul className="divide-y rounded-md border">
          {others.map((m) => (
            <li key={m.id}>
              <Link
                href={`/affaires/${m.slug}`}
                prefetch={false}
                className="group flex min-h-11 items-center gap-3 px-3 py-3 transition-colors hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary motion-reduce:transition-none"
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold group-hover:underline">
                    {m.politician.fullName}
                  </span>
                  <span className="line-clamp-2 text-sm text-muted-foreground">{m.title}</span>
                </span>
                <Badge
                  variant="outline"
                  className={`shrink-0 ${INVOLVEMENT_COLORS[m.involvement]}`}
                >
                  {INVOLVEMENT_LABELS[m.involvement]}
                </Badge>
                <ChevronRight
                  className="h-4 w-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
              </Link>
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground">
          La situation de chaque personne figure sur sa propre fiche.
        </p>
      </CardContent>
    </Card>
  );
}
