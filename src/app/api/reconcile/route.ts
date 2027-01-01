import { NextResponse } from "next/server";
import { z } from "zod";
import { safeJsonParse } from "@/lib/api/safe-json";
import { withPublicRoute } from "@/lib/api/with-public-route";
import { db } from "@/lib/db";
import {
  birthDateWindow,
  nameTokens,
  parseBirthDate,
  pickMatchIndex,
  scoreCandidate,
} from "@/lib/reconcile/score";
import {
  lexicalNameWhere,
  orderByIds,
  searchPoliticianIdsByName,
} from "@/lib/search/politician-name";

/** Un lot OpenRefine en compte dix ; au-delà de cinquante, le client découpe son fichier. */
const MAX_QUERIES_PER_BATCH = 50;
/** Requêtes d'un même lot menées de front, pour ne pas monopoliser les connexions à la base. */
const QUERY_CONCURRENCY = 5;
/**
 * Fiches notées par requête, au-delà du nombre rendu : les homonymes sortent par notoriété, et
 * celui que la date de naissance désigne peut être le moins connu.
 */
const CANDIDATE_POOL = 50;
/** Fiches nées le jour indiqué et partageant un mot du nom : une poignée, même pour un nom courant. */
const BIRTH_DATE_POOL = 20;
/** Mots du nom soumis à cette recherche : au-delà, la requête n'est plus un nom de personne. */
const BIRTH_DATE_MAX_WORDS = 8;

const reconciliationQuerySchema = z.object({
  query: z.string().min(1).max(500),
  type: z.string().optional(),
  limit: z.number().int().min(1).max(25).optional(),
  properties: z.array(z.object({ pid: z.string(), v: z.string() })).optional(),
});

const reconciliationQueriesSchema = z
  .record(z.string(), reconciliationQuerySchema)
  .refine((queries) => Object.keys(queries).length <= MAX_QUERIES_PER_BATCH, {
    message: `At most ${MAX_QUERIES_PER_BATCH} queries per batch`,
  });

type ReconciliationQuery = z.infer<typeof reconciliationQuerySchema>;

interface ReconciliationResult {
  id: string;
  name: string;
  score: number;
  match: boolean;
  type: Array<{ id: string; name: string }>;
  description: string;
}

/**
 * W3C Reconciliation Service API v0.2
 * https://www.w3.org/community/reports/reconciliation/CG-FINAL-specs-0.2-20230410/
 */
export const GET = withPublicRoute(async (request) => {
  const url = new URL(request.url);
  const queriesParam = url.searchParams.get("queries");

  if (!queriesParam) {
    // Service manifest
    return NextResponse.json({
      versions: ["0.2"],
      name: "Poligraph: French Politicians Reconciliation Service",
      identifierSpace: "https://poligraph.fr/politiques/",
      schemaSpace: "https://poligraph.fr/schema/",
      defaultTypes: [{ id: "Politician", name: "Politicien" }],
    });
  }

  const raw = safeJsonParse(queriesParam);
  if (!raw.success) {
    return NextResponse.json({ error: "Invalid JSON in queries parameter" }, { status: 400 });
  }

  const parsed = reconciliationQueriesSchema.safeParse(raw.data);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid queries format", issues: parsed.error.issues },
      { status: 400 }
    );
  }
  return handleQueries(parsed.data as Record<string, ReconciliationQuery>);
});

export const POST = withPublicRoute(async (request) => {
  const bodyText = await request.text();
  const raw = safeJsonParse(bodyText);
  if (!raw.success) {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const body = raw.data;
  const input =
    typeof body === "object" && body !== null && !Array.isArray(body) && "queries" in body
      ? (body as Record<string, unknown>).queries
      : body;

  const parsed = reconciliationQueriesSchema.safeParse(input);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid queries format", issues: parsed.error.issues },
      { status: 400 }
    );
  }
  return handleQueries(parsed.data as Record<string, ReconciliationQuery>);
});

async function handleQueries(queries: Record<string, ReconciliationQuery>): Promise<NextResponse> {
  const entries = Object.entries(queries);
  const results: Record<string, { result: ReconciliationResult[] }> = {};

  for (let start = 0; start < entries.length; start += QUERY_CONCURRENCY) {
    const chunk = entries.slice(start, start + QUERY_CONCURRENCY);
    const resolved = await Promise.all(chunk.map(([, query]) => reconcileOne(query)));
    chunk.forEach(([key], index) => {
      results[key] = { result: resolved[index]! };
    });
  }

  return NextResponse.json(results);
}

async function reconcileOne(query: ReconciliationQuery): Promise<ReconciliationResult[]> {
  const limit = query.limit ?? 5;
  const queryTokens = nameTokens(query.query);
  if (queryTokens.length === 0) return [];

  // Recherche de personnes commune au site : sans accents, mots dans n'importe quel ordre,
  // puis noms approchants si rien ne correspond.
  const { ids } = await searchPoliticianIdsByName(query.query, { limit: CANDIDATE_POOL });

  const props = new Map((query.properties ?? []).map((p) => [p.pid, p.v]));
  const hints = {
    birthDate: parseBirthDate(props.get("birthDate")),
    department: props.get("department")?.trim() || null,
  };

  // La recherche exige tous les mots tapés : un deuxième prénom absent de la fiche l'écarte.
  // La date de naissance la rattrape, parmi les fiches qui partagent un mot du nom.
  const sharedWord = queryTokens
    .slice(0, BIRTH_DATE_MAX_WORDS)
    .flatMap((token) => lexicalNameWhere(token) ?? []);
  const bornThatDay =
    hints.birthDate && sharedWord.length > 0
      ? await db.politician.findMany({
          where: {
            publicationStatus: "PUBLISHED",
            birthDate: birthDateWindow(hints.birthDate),
            id: { notIn: ids },
            OR: sharedWord,
          },
          select: { id: true },
          orderBy: [{ prominenceScore: "desc" }, { id: "asc" }],
          take: BIRTH_DATE_POOL,
        })
      : [];

  const poolIds = [...new Set([...ids, ...bornThatDay.map((row) => row.id)])];
  if (poolIds.length === 0) return [];

  const rows = await db.politician.findMany({
    where: { id: { in: poolIds }, publicationStatus: "PUBLISHED" },
    select: {
      id: true,
      publicId: true,
      fullName: true,
      birthDate: true,
      slug: true,
      mandates: {
        where: { isCurrent: true },
        select: { type: true, constituency: true, departmentCode: true },
        take: 10,
      },
    },
  });
  const candidates = orderByIds(rows, poolIds);

  const scores = candidates.map((candidate) =>
    scoreCandidate(
      queryTokens,
      {
        fullName: candidate.fullName,
        birthDate: candidate.birthDate,
        departmentCodes: candidate.mandates.flatMap((m) => m.departmentCode ?? []),
      },
      hints
    )
  );
  const picked = pickMatchIndex(scores);
  // Au plafond, un homonyme a pu rester hors de la liste : seule une date de naissance
  // concordante autorise encore à retenir une fiche d'office.
  const poolIsComplete = ids.length < CANDIDATE_POOL;
  const matchIndex =
    picked !== null && (poolIsComplete || scores[picked]!.birthDateMatches) ? picked : null;

  return (
    candidates
      .map((candidate, index) => {
        const mandateDesc = candidate.mandates
          .slice(0, 3)
          .map((m) => `${m.type}${m.constituency ? ` (${m.constituency})` : ""}`)
          .join(", ");

        return {
          id: candidate.publicId ?? candidate.slug,
          name: candidate.fullName,
          score: scores[index]!.score,
          match: index === matchIndex,
          type: [{ id: "Politician", name: "Politicien" }],
          description: mandateDesc || "Politicien français",
        };
      })
      // Tri stable : à score égal, l'ordre de la recherche (notoriété) est conservé.
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
  );
}
