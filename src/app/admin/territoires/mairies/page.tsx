import Link from "next/link";
import { Card } from "@/components/ui/card";
import { db } from "@/lib/db";
import { parseEvenementPayload, phraseEvenement } from "@/lib/territoires/evenements";
import { formatDate } from "@/lib/utils";
import { ElectionAnnuleeForm, RemplacerMaireForm, RetirerAnnulation } from "./MairieForms";

export const metadata = {
  title: "Mairies : corrections sourcées (admin)",
  robots: { index: false },
};

/** Both lists are the latest entries: a correction is rare, a handful a month at most. */
const LIST_SIZE = 30;

async function loadMairesCorriges() {
  return db.mandate.findMany({
    where: { type: "MAIRE", isCurrent: true, source: "MANUAL" },
    orderBy: { createdAt: "desc" },
    take: LIST_SIZE,
    select: {
      id: true,
      startDate: true,
      sourceUrl: true,
      createdAt: true,
      politician: { select: { fullName: true, slug: true } },
      localData: { select: { commune: { select: { id: true, name: true } } } },
    },
  });
}

async function loadAnnulations() {
  const rows = await db.territoireEvenement.findMany({
    where: { type: "ELECTION_ANNULEE", status: "PUBLISHED" },
    orderBy: { occurredOn: "desc" },
    take: LIST_SIZE,
    select: {
      id: true,
      territoryCode: true,
      occurredOn: true,
      payload: true,
      sourceLabel: true,
      sourceUrl: true,
    },
  });
  return rows.map((row) => {
    const evenement = parseEvenementPayload("ELECTION_ANNULEE", row.payload);
    return { ...row, phrase: evenement ? phraseEvenement(evenement) : null };
  });
}

export default async function AdminMairiesPage() {
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const [maires, annulations] = await Promise.all([loadMairesCorriges(), loadAnnulations()]);

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-display font-bold tracking-tight">Mairies</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Corrections sourcées quand le répertoire national des élus est en retard : élection
          partielle, élection annulée. Chaque saisie cite son acte et se publie à l{"'"}
          enregistrement. La synchro du répertoire ne touche pas un maire saisi ici tant que le
          registre qu{"'"}elle lit est plus ancien que la saisie.
        </p>
      </header>

      <Card className="space-y-3 p-5">
        <h2 className="font-semibold">Enregistrer le maire en fonction</h2>
        <p className="text-sm text-muted-foreground">
          Le ou les maires en place pour la commune sont clos à la date saisie. La fiche du maire
          doit exister et être publiée pour que son nom s{"'"}affiche : sinon, créez-la d{"'"}abord
          dans{" "}
          <Link href="/admin/politiques/nouveau" className="text-primary underline">
            Nouvelle fiche
          </Link>
          .
        </p>
        <RemplacerMaireForm aujourdhui={aujourdhui} />
      </Card>

      <Card className="space-y-3 p-5">
        <h2 className="font-semibold">Signaler une élection annulée</h2>
        <p className="text-sm text-muted-foreground">
          Affiché sur la page de la commune, au-dessus du maire et des résultats. La même décision
          saisie deux fois met à jour la mention.
        </p>
        <ElectionAnnuleeForm aujourdhui={aujourdhui} />
      </Card>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Maires saisis à la main, en fonction</h2>
        {maires.length === 0 && <p className="text-sm">Aucun.</p>}
        <ul className="divide-y rounded-xl border">
          {maires.map((m) => (
            <li key={m.id} className="p-3 text-sm">
              <Link href={`/politiques/${m.politician.slug}`} className="font-semibold underline">
                {m.politician.fullName}
              </Link>{" "}
              : maire de {m.localData?.commune?.name ?? "?"} ({m.localData?.commune?.id ?? "?"})
              depuis le {formatDate(m.startDate)}, saisi le {formatDate(m.createdAt)}.{" "}
              {m.sourceUrl && (
                <a
                  href={m.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary underline"
                >
                  Source
                </a>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Annulations publiées</h2>
        {annulations.length === 0 && <p className="text-sm">Aucune.</p>}
        <ul className="divide-y rounded-xl border">
          {annulations.map((a) => (
            <li key={a.id} className="space-y-2 p-3 text-sm">
              <p>
                <span className="font-semibold">{a.territoryCode}</span>, décision du{" "}
                {formatDate(a.occurredOn)} : {a.phrase ?? "mention illisible, non affichée"}{" "}
                <a
                  href={a.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary underline"
                >
                  {a.sourceLabel}
                </a>
              </p>
              <RetirerAnnulation id={a.id} />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
