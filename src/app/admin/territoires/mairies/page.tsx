import Link from "next/link";
import { Card } from "@/components/ui/card";
import { db } from "@/lib/db";
import { parseEvenementPayload, phraseEvenement } from "@/lib/territoires/evenements";
import { formatDate } from "@/lib/utils";
import {
  DelegationSpecialeForm,
  ElectionAnnuleeForm,
  RemplacerMaireForm,
  RetirerEvenement,
} from "./MairieForms";

export const metadata = {
  title: "Mairies : corrections sourcées (admin)",
  robots: { index: false },
};

/** The lists are the latest entries: a correction is rare, a handful a month at most. */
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

async function loadEvenements(type: "ELECTION_ANNULEE" | "DELEGATION_SPECIALE") {
  const rows = await db.territoireEvenement.findMany({
    where: { type, status: "PUBLISHED" },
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
    const evenement = parseEvenementPayload(type, row.payload);
    let phrase: string | null = null;
    if (evenement) phrase = phraseEvenement(evenement);
    let president: string | null = null;
    if (evenement?.type === "DELEGATION_SPECIALE") president = evenement.president;
    return { ...row, phrase, president };
  });
}

export default async function AdminMairiesPage() {
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const [maires, annulations, delegations] = await Promise.all([
    loadMairesCorriges(),
    loadEvenements("ELECTION_ANNULEE"),
    loadEvenements("DELEGATION_SPECIALE"),
  ]);

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-display font-bold tracking-tight">Mairies</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Corrections sourcées quand le répertoire national des élus est en retard : élection
          partielle, élection annulée, délégation spéciale. Chaque saisie cite son acte et se publie
          à l{"'"}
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

      <Card className="space-y-3 p-5">
        <h2 className="font-semibold">Enregistrer une délégation spéciale</h2>
        <p className="text-sm text-muted-foreground">
          Quand le préfet nomme une délégation spéciale (élection annulée, conseil dissous). Le ou
          les maires en place sont clos à cette date : la page de la commune ne nomme plus de maire
          et indique la délégation, son président et la source. La délégation cesse de s{"'"}
          afficher dès que le maire élu à la partielle est enregistré ci-dessus.
        </p>
        <DelegationSpecialeForm aujourdhui={aujourdhui} />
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
              <RetirerEvenement id={a.id} />
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Délégations spéciales publiées</h2>
        {delegations.length === 0 && <p className="text-sm">Aucune.</p>}
        <ul className="divide-y rounded-xl border">
          {delegations.map((d) => (
            <li key={d.id} className="space-y-2 p-3 text-sm">
              <p>
                <span className="font-semibold">{d.territoryCode}</span>, en fonction depuis le{" "}
                {formatDate(d.occurredOn)}
                {d.president && <>, présidée par {d.president}</>}.{" "}
                {!d.phrase && "Mention illisible, non affichée. "}
                <a
                  href={d.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary underline"
                >
                  {d.sourceLabel}
                </a>
              </p>
              <RetirerEvenement id={d.id} />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
