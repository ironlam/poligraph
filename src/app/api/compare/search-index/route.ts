import { NextRequest, NextResponse } from "next/server";
import { cacheTag, cacheLife } from "next/cache";
import { db } from "@/lib/db";
import type { MandateType } from "@/generated/prisma";
import { withPublicRoute } from "@/lib/api/with-public-route";
import { withCache } from "@/lib/cache";
import { PUBLIC_PARTY_WHERE, PUBLIC_POLITICIAN_WHERE } from "@/lib/api/public-contract";
import {
  CATEGORY_MANDATE_TYPES,
  COMPARE_CATEGORIES,
  type CompareCategory,
  type CompareGroupEntry,
  type ComparePartyEntry,
  type ComparePoliticianEntry,
  type CompareSearchIndex,
} from "@/types/compare";

/**
 * Index du sélecteur de la page Comparer, une catégorie à la fois.
 *
 * Le sélecteur ne propose que des personnes ayant un mandat en cours du type de la catégorie :
 * 573 députés, 348 sénateurs, 35 ministres en novembre 2026. L'index envoyait auparavant les
 * 36 789 fiches publiées (environ 7 Mo de JSON) à chaque visite, dont 98 % ne pouvaient pas être
 * choisies.
 *
 * Coût : cinq URL possibles (une par catégorie), donc cinq entrées CDN partagées par tous les
 * visiteurs, jamais une par saisie. La lecture en base est mise en cache (`synced`) et purgée par
 * tag ; la recherche elle-même se fait dans le navigateur, sans aller-retour serveur.
 */

type PoliticianCategory = "deputes" | "senateurs" | "ministres";

async function getPoliticianIndex(cat: PoliticianCategory): Promise<ComparePoliticianEntry[]> {
  "use cache";
  // Le sigle et la couleur du parti sont affichés : sa modification doit aussi purger.
  cacheTag("politicians", "parties");
  cacheLife("synced");

  const mandateTypes = CATEGORY_MANDATE_TYPES[cat]!;
  // Un mandat en cours du bon type, n'importe lequel : la même règle que `getPreview`, qui valide
  // les URL partagées. Avant, seul le dernier mandat en date comptait, et un député devenu aussi
  // conseiller municipal disparaissait du sélecteur.
  const currentMandate = { isCurrent: true, type: { in: mandateTypes as MandateType[] } };

  const politicians = await db.politician.findMany({
    where: { ...PUBLIC_POLITICIAN_WHERE, mandates: { some: currentMandate } },
    select: {
      slug: true,
      fullName: true,
      photoUrl: true,
      currentParty: { select: { shortName: true, color: true } },
      mandates: {
        where: currentMandate,
        select: { type: true },
        orderBy: { startDate: "desc" },
        take: 1,
      },
    },
    orderBy: [{ prominenceScore: "desc" }, { lastName: "asc" }, { id: "asc" }],
  });

  return politicians.map((p) => ({
    slug: p.slug,
    fullName: p.fullName,
    photoUrl: p.photoUrl,
    partyShortName: p.currentParty?.shortName ?? null,
    partyColor: p.currentParty?.color ?? null,
    mandateType: p.mandates[0]!.type,
  }));
}

async function getPartyIndex(): Promise<ComparePartyEntry[]> {
  "use cache";
  // `PUBLIC_PARTY_WHERE` et le nombre de membres dépendent des fiches publiées : une modification
  // de fiche (publication, parti actuel) ne purge que `politicians`.
  cacheTag("parties", "politicians");
  cacheLife("synced");

  const parties = await db.party.findMany({
    where: {
      ...PUBLIC_PARTY_WHERE,
      dissolvedDate: null,
    },
    select: {
      id: true,
      slug: true,
      name: true,
      shortName: true,
      color: true,
      logoUrl: true,
      _count: {
        select: { politicians: { where: PUBLIC_POLITICIAN_WHERE } },
      },
    },
    orderBy: [{ name: "asc" }],
  });

  // Les partis qui comptent le plus de membres d'abord, puis par nom.
  return parties
    .map((p) => ({
      // Sans slug, l'id : `getPreview` accepte l'un ou l'autre dans l'URL.
      slug: p.slug ?? p.id,
      name: p.name,
      shortName: p.shortName,
      color: p.color,
      logoUrl: p.logoUrl,
      memberCount: p._count.politicians,
    }))
    .sort((a, b) => b.memberCount - a.memberCount || a.name.localeCompare(b.name));
}

async function getGroupIndex(): Promise<CompareGroupEntry[]> {
  "use cache";
  // Le nombre de membres suit les mandats en cours, purgés avec les fiches.
  cacheTag("groups", "politicians");
  cacheLife("synced");

  const groups = await db.parliamentaryGroup.findMany({
    where: {
      mandates: { some: { mandate: { isCurrent: true } } },
    },
    select: {
      id: true,
      code: true,
      name: true,
      shortName: true,
      color: true,
      chamber: true,
      _count: { select: { mandates: { where: { mandate: { isCurrent: true } } } } },
    },
    orderBy: { name: "asc" },
  });

  return groups.map((g) => ({
    id: g.id,
    code: g.code,
    name: g.name,
    shortName: g.shortName,
    color: g.color,
    chamber: g.chamber,
    memberCount: g._count.mandates,
  }));
}

async function getSearchIndex(cat: CompareCategory): Promise<CompareSearchIndex> {
  switch (cat) {
    case "partis":
      return { category: cat, parties: await getPartyIndex() };
    case "groupes":
      return { category: cat, groups: await getGroupIndex() };
    case "deputes":
    case "senateurs":
    case "ministres":
      return { category: cat, politicians: await getPoliticianIndex(cat) };
  }
}

function parseCategory(raw: string | null): CompareCategory | null {
  if (raw && (COMPARE_CATEGORIES as readonly string[]).includes(raw)) {
    return raw as CompareCategory;
  }
  return null;
}

export const GET = withPublicRoute(async (request: NextRequest) => {
  const cat = parseCategory(request.nextUrl.searchParams.get("cat"));
  if (!cat) {
    return NextResponse.json(
      { error: `Paramètre cat attendu : ${COMPARE_CATEGORIES.join(", ")}` },
      { status: 400 }
    );
  }
  return withCache(NextResponse.json(await getSearchIndex(cat)), "static");
});
