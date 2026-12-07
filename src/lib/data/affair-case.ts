import { cacheTag, cacheLife } from "next/cache";
import { db } from "@/lib/db";
import { PUBLIC_POLITICIAN_WHERE } from "@/lib/api/public-contract";
import { getPublishedAffairWhere } from "@/lib/affairs/public-filters";
import { getCaseMemberSituation } from "@/lib/affairs/case-member-situation";
import { isIndexableAffairCase, isPublicAffairCase } from "@/lib/seo/affair-case-robots";

export interface PublicAffairCaseMember {
  id: string;
  slug: string;
  fullName: string;
  photoUrl: string | null;
  blobPhotoUrl: string | null;
  /** Plain label: the person's own situation (see getCaseMemberSituation). */
  situation: string;
}

export interface PublicAffairCase {
  slug: string;
  title: string;
  summary: string | null;
  indexable: boolean;
  /** Last change of the case or of one of its public fiches. */
  modifiedAt: Date;
  members: PublicAffairCaseMember[];
}

const collator = new Intl.Collator("fr", { sensitivity: "base" });

/**
 * The public dossier commun page (#1479). Null when the case does not exist or gathers fewer
 * than two public fiches. Tagged "affairs": a status change on any member fiche purges it
 * (invalidateEntity("affair")), otherwise the page would show a stale, hence false, status.
 * Tagged "politicians" too: the page stores each member's name, photo and death date, and an
 * admin edit of a politician only purges that tag (invalidateEntity("politician")).
 */
export async function getPublicAffairCase(slug: string): Promise<PublicAffairCase | null> {
  "use cache";
  cacheTag("affairs", "politicians");
  cacheLife("synced");

  const found = await db.affairCase.findUnique({
    where: { slug },
    select: {
      slug: true,
      title: true,
      summary: true,
      updatedAt: true,
      affairs: {
        // Published fiches of public politicians: the only members a public page may show.
        where: { ...getPublishedAffairWhere(), politician: PUBLIC_POLITICIAN_WHERE },
        select: {
          id: true,
          slug: true,
          status: true,
          involvement: true,
          jurisdictionOrder: true,
          updatedAt: true,
          politician: {
            select: {
              fullName: true,
              firstName: true,
              lastName: true,
              civility: true,
              deathDate: true,
              photoUrl: true,
              blobPhotoUrl: true,
            },
          },
        },
      },
    },
  });
  if (!found || !isPublicAffairCase(found.affairs.length)) return null;

  // Alphabetical by last name: no order that would rank people by gravity or by date.
  const sorted = [...found.affairs].sort(
    (a, b) =>
      collator.compare(a.politician.lastName, b.politician.lastName) ||
      collator.compare(a.politician.firstName, b.politician.firstName)
  );

  const modifiedAt = new Date(
    Math.max(found.updatedAt.getTime(), ...found.affairs.map((a) => a.updatedAt.getTime()))
  );

  return {
    slug: found.slug,
    title: found.title,
    summary: found.summary?.trim() || null,
    indexable: isIndexableAffairCase({
      publicFicheCount: found.affairs.length,
      summary: found.summary,
    }),
    modifiedAt,
    members: sorted.map((a) => ({
      id: a.id,
      slug: a.slug,
      fullName: a.politician.fullName,
      photoUrl: a.politician.photoUrl,
      blobPhotoUrl: a.politician.blobPhotoUrl,
      situation: getCaseMemberSituation(a),
    })),
  };
}

/** Shared directory for the listing and the static paths, without members' judicial statuses. */
export interface PublicAffairCaseSummary {
  slug: string;
  title: string;
  publicFicheCount: number;
  /** Same verdict as the case page and the sitemap (isIndexableAffairCase). */
  indexable: boolean;
}

/**
 * Every public case, alphabetical. One row per case (title, slug, count, verdict), never the
 * members: the directory page renders all of them as links, so the payload must stay a line per
 * case. Read by the /affaires landing (a few featured cases), the /affaires/dossiers directory,
 * the search suggestions and generateStaticParams.
 */
export async function getPublicAffairCases(): Promise<PublicAffairCaseSummary[]> {
  "use cache";
  cacheTag("affairs", "politicians");
  cacheLife("synced");

  const cases = await db.affairCase.findMany({
    select: {
      slug: true,
      title: true,
      summary: true,
      _count: {
        select: {
          affairs: { where: { ...getPublishedAffairWhere(), politician: PUBLIC_POLITICIAN_WHERE } },
        },
      },
    },
  });
  return cases
    .filter((c) => isPublicAffairCase(c._count.affairs))
    .sort((a, b) => collator.compare(a.title, b.title) || collator.compare(a.slug, b.slug))
    .map((c) => ({
      slug: c.slug,
      title: c.title,
      publicFicheCount: c._count.affairs,
      indexable: isIndexableAffairCase({ publicFicheCount: c._count.affairs, summary: c.summary }),
    }));
}

/** Slugs of the cases that have a public page, for generateStaticParams. */
export async function getPublicAffairCaseSlugs(): Promise<string[]> {
  return (await getPublicAffairCases()).map((c) => c.slug);
}
