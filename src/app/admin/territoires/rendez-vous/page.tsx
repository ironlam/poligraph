import { CANDIDATS_SITES } from "@/config/candidats-sites";
import { Card } from "@/components/ui/card";
import { db } from "@/lib/db";
import { getElectionIdBySlug } from "@/lib/elections/election-id";
import { parseEvenementPayload, phraseEvenement } from "@/lib/territoires/evenements";
import { territoireCommunePath } from "@/lib/territoires/paths";
import { departementDeLaCommune, RENDEZ_VOUS_ELECTION } from "@/lib/territoires/rendez-vous-liens";
import { formatDate } from "@/lib/utils";
import { BrouillonVeille } from "../veille/BrouillonVeille";
import { RendezVousConfirmation } from "./RendezVousConfirmation";
import { RendezVousSaisie } from "./RendezVousSaisie";

export const metadata = {
  title: "Rendez-vous des candidats (admin)",
  robots: { index: false },
};

const PAGE_SIZE = 50;
const ENDPOINT = "/api/admin/territoires/rendez-vous";

/** The candidates whose official site is in the register: the only ones a meeting can cite. */
async function loadCandidats() {
  const electionId = await getElectionIdBySlug(RENDEZ_VOUS_ELECTION);
  if (!electionId) return [];
  const rows = await db.candidacy.findMany({
    where: { electionId, politician: { slug: { in: Object.keys(CANDIDATS_SITES) } } },
    orderBy: { candidateName: "asc" },
    take: 100,
    select: { id: true, candidateName: true, politician: { select: { slug: true } } },
  });
  return rows.map((r) => ({
    id: r.id,
    nom: r.candidateName,
    site: `https://www.${CANDIDATS_SITES[r.politician!.slug]![0]}/`,
  }));
}

async function loadBrouillons(candidacyIds: string[]) {
  // Read through the (candidacyId, status, occurredOn) index: the commune rows of the table are
  // mayors and election results by the tens of thousands, and none of them is walked here.
  const rows = await db.territoireEvenement.findMany({
    where: { candidacyId: { in: candidacyIds }, status: "DRAFT" },
    orderBy: { occurredOn: "asc" },
    take: PAGE_SIZE,
    select: {
      id: true,
      type: true,
      territoryType: true,
      territoryCode: true,
      occurredOn: true,
      payload: true,
      sourceLabel: true,
      sourceUrl: true,
    },
  });
  return rows.map((r) => {
    const evenement = parseEvenementPayload(r.type, r.payload);
    const lieu = evenement?.type === "RENDEZ_VOUS_CANDIDAT" ? evenement.lieu : null;
    return {
      ...r,
      endpoint: ENDPOINT,
      phrase: evenement ? phraseEvenement(evenement) : null,
      territoire:
        lieu && r.territoryCode
          ? {
              nom: `${lieu} (${departementDeLaCommune(r.territoryCode) ?? r.territoryCode})`,
              href: territoireCommunePath(r.territoryCode, lieu),
            }
          : null,
    };
  });
}

/** Published meetings of the last 60 days that no press article has confirmed yet. */
async function loadAConfirmer(candidacyIds: string[]) {
  const jour = new Date();
  const rows = await db.territoireEvenement.findMany({
    where: {
      candidacyId: { in: candidacyIds },
      status: "PUBLISHED",
      occurredOn: { lte: jour, gte: new Date(jour.getTime() - 60 * 86_400_000) },
      // Filtered before the limit: confirmed meetings must not fill the page.
      payload: { path: ["confirme"], equals: false },
    },
    orderBy: { occurredOn: "desc" },
    take: PAGE_SIZE,
    select: { id: true, type: true, occurredOn: true, payload: true, sourceUrl: true },
  });
  return rows.flatMap((r) => {
    const evenement = parseEvenementPayload(r.type, r.payload);
    if (evenement?.type !== "RENDEZ_VOUS_CANDIDAT" || evenement.confirme) return [];
    return [{ ...r, phrase: phraseEvenement(evenement) }];
  });
}

export default async function AdminRendezVousPage() {
  const candidats = await loadCandidats();
  const ids = candidats.map((c) => c.id);
  const [brouillons, aConfirmer] = await Promise.all([loadBrouillons(ids), loadAConfirmer(ids)]);
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-display font-bold tracking-tight">
          Rendez-vous des candidats
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Réunions publiques, meetings et déplacements annoncés par une campagne sur son site
          officiel. Seulement ceux où le candidat est annoncé en personne, jamais l&apos;agenda de
          son parti. Rien ne se publie sans vous.
        </p>
      </header>

      <Card className="space-y-3 p-5">
        <h2 className="font-semibold">Ajouter un rendez-vous lu sur un site de campagne</h2>
        <ul className="flex flex-wrap gap-x-4 text-sm">
          {candidats.map((c) => (
            <li key={c.id}>
              <a
                href={c.site}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center text-primary underline"
              >
                Site de {c.nom} (nouvel onglet)
              </a>
            </li>
          ))}
        </ul>
        <RendezVousSaisie candidats={candidats} />
      </Card>

      {brouillons.length === 0 && <p className="text-sm">Aucun brouillon en attente.</p>}
      {brouillons.map((b) => (
        <BrouillonVeille key={b.id} brouillon={b} />
      ))}

      {aConfirmer.length > 0 && (
        <section className="space-y-4">
          <header>
            <h2 className="text-lg font-semibold">Passés, à confirmer par la presse</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Publiés et passés depuis moins de 60 jours. Un article d&apos;un titre du registre de
              presse qui rapporte la tenue du rendez-vous fait passer la phrase de « annoncé » à «
              tenu ». Sans article, ne rien faire : le rendez-vous reste « annoncé ».
            </p>
          </header>
          {aConfirmer.map((r) => (
            <Card key={r.id} className="space-y-3 p-5">
              <p className="text-sm text-muted-foreground">{formatDate(r.occurredOn)}</p>
              <h3 className="font-semibold">{r.phrase}</h3>
              <a
                href={r.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center text-sm text-primary underline [overflow-wrap:anywhere]"
              >
                Ouvrir l&apos;annonce (nouvel onglet)
              </a>
              <RendezVousConfirmation id={r.id} />
            </Card>
          ))}
        </section>
      )}
    </div>
  );
}
