/**
 * Import the results by commune of one election from the aggregated elections dataset.
 *
 * Usage:
 *   npm run sync:resultats-agreges -- --election=europeennes-2024              (preview)
 *   npm run sync:resultats-agreges -- --election=europeennes-2024 --write
 *   ... --round=1  to import one round only
 *
 * The election row must exist: run `npm run seed:elections` first. Preview reads the dataset and
 * the database, writes nothing. --write replaces each round in one transaction.
 */

import "dotenv/config";
import { db } from "@/lib/db";
import {
  apparier,
  ecrireTour,
  planifierTour,
  RESULTATS_AGREGES,
} from "@/services/sync/resultats-agreges";

const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split("=")[1];
const fr = (n: number) => n.toLocaleString("fr-FR");

async function main() {
  const slug = arg("election");
  const config = slug ? RESULTATS_AGREGES[slug] : undefined;
  if (!slug || !config) {
    throw new Error(`--election= attendu parmi : ${Object.keys(RESULTATS_AGREGES).join(", ")}`);
  }
  const roundArg = arg("round");
  const tours = roundArg ? config.tours.filter((t) => String(t) === roundArg) : config.tours;
  if (tours.length === 0) throw new Error(`Tour ${roundArg} absent de ${slug}`);
  const write = process.argv.includes("--write");

  const election = await db.election.findUnique({ where: { slug }, select: { id: true } });
  if (!election && write)
    throw new Error(`Élection ${slug} absente : lancer npm run seed:elections`);
  if (!election)
    console.log(`Élection ${slug} absente de la base : aperçu sans candidature existante.`);

  for (const tour of tours) {
    console.log(`\n=== ${slug}, tour ${tour} ${write ? "(écriture)" : "(aperçu)"} ===`);
    const plan = await planifierTour(slug, tour);
    const existantes = !election
      ? []
      : await db.candidacy.findMany({
          where: { electionId: election.id },
          select: { id: true, listName: true, candidateName: true, constituencyCode: true },
        });
    const appariement = apparier(plan.candidats, await config.preparer(tour), existantes);

    const raisons: Record<string, number> = {};
    for (const n of plan.nonEtablis) raisons[n.raison] = (raisons[n.raison] ?? 0) + 1;
    console.log(`Communes avec résultats : ${fr(plan.tours.length)}`);
    console.log(`Lignes de résultat (voix > 0) : ${fr(plan.resultats.length)}`);
    console.log(
      `Candidatures : ${fr(appariement.idParCible.size)} retrouvées, ${fr(appariement.aCreer.length)} à créer`
    );
    console.log(`Communes non établies : ${JSON.stringify(raisons)}`);
    console.log(
      `Communes partagées entre plusieurs périmètres : ${fr(plan.tours.filter((t) => (t.perimetres?.length ?? 0) > 1).length)}`
    );
    console.log(`Bureaux où voix et exprimés diffèrent, tels que publiés : ${plan.ecarts.length}`);
    for (const e of plan.ecarts.slice(0, 10)) console.log(`   ${JSON.stringify(e)}`);
    const temoin = plan.tours.find((t) => t.codeCommune === (arg("commune") ?? "29019"));
    if (temoin) console.log(`Témoin : ${JSON.stringify(temoin)}`);

    if (!write || !election) continue;
    const r = await ecrireTour({ electionId: election.id, slug, tour, plan, appariement });
    console.log(
      `Écrit : ${fr(r.candidaturesCreees)} candidatures créées, ${fr(r.tours)} communes, ${fr(r.resultats)} résultats`
    );
  }
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
