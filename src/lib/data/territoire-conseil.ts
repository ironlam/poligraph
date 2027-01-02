import { cacheLife, cacheTag } from "next/cache";
import {
  CONSEIL_DOCUMENTS_LECTURE,
  CONSEIL_PAGE_MIN_POPULATION,
  CONSEIL_SEANCES_LIMITE,
  type ConseilDocument,
} from "@/config/conseil-municipal";
import { aUneMairie } from "@/config/territoires-agir";
import { db } from "@/lib/db";
import { isMissingTableError } from "@/lib/data/commune-population";
import { grouperParSeance, hoteAffiche } from "@/lib/territoires/conseil-signalement";
import { isEvenementSourceUrl, parseEvenementPayload } from "@/lib/territoires/evenements";

/**
 * Public read of the reported documents of the sessions of one municipal council. PUBLISHED only:
 * a draft or a rejected report never leaves the admin.
 */

export interface DocumentSeance {
  id: string;
  /** ISO date of the session. */
  date: string;
  document: ConseilDocument;
  url: string;
  /** Host of the document, without `www.`: shown next to the link. */
  hote: string;
}

export interface SeancesConseil {
  seances: Array<{ date: string; documents: DocumentSeance[] }>;
  /** Published documents counted, all sessions together, within the read bound. */
  total: number;
  /** True when older sessions were left out (bound of the page). */
  tronque: boolean;
}

/** Same tag as the other readers of the commune: a publication purges it with the page. */
export async function getSeancesConseil(inseeCode: string): Promise<SeancesConseil> {
  "use cache";
  cacheLife("synced");
  cacheTag("territoires", `territoire:${inseeCode}`);

  let rows;
  try {
    rows = await db.territoireEvenement.findMany({
      where: {
        territoryType: "COM",
        territoryCode: inseeCode,
        status: "PUBLISHED",
        type: "DOCUMENT_CONSEIL_MUNICIPAL",
      },
      orderBy: [{ occurredOn: "desc" }, { createdAt: "asc" }],
      // One row past the bound: it tells whether the oldest session read goes on beyond it.
      take: CONSEIL_DOCUMENTS_LECTURE + 1,
      select: { id: true, occurredOn: true, payload: true, sourceUrl: true },
    });
  } catch (error) {
    if (isMissingTableError(error)) return { seances: [], total: 0, tronque: false };
    throw error;
  }

  const auPlafond = rows.length > CONSEIL_DOCUMENTS_LECTURE;
  const lus = auPlafond ? rows.slice(0, CONSEIL_DOCUMENTS_LECTURE) : rows;
  // The date of the look-ahead row: only a session that reaches it may be missing documents.
  const dateSuivante = auPlafond
    ? rows[CONSEIL_DOCUMENTS_LECTURE]!.occurredOn.toISOString().slice(0, 10)
    : null;
  const documents = lus.flatMap((row): DocumentSeance[] => {
    const evenement = parseEvenementPayload("DOCUMENT_CONSEIL_MUNICIPAL", row.payload);
    if (evenement?.type !== "DOCUMENT_CONSEIL_MUNICIPAL") return [];
    if (!isEvenementSourceUrl(row.sourceUrl)) return [];
    return [
      {
        id: row.id,
        date: row.occurredOn.toISOString().slice(0, 10),
        document: evenement.document,
        url: row.sourceUrl,
        hote: hoteAffiche(row.sourceUrl),
      },
    ];
  });
  // A session cut by the bound is left out whole; a complete one at the bound is kept. When the
  // cut session is the only one read, it is shown as read rather than emptying the page.
  const sansCoupee = dateSuivante ? documents.filter((d) => d.date !== dateSuivante) : documents;
  const complets = sansCoupee.length > 0 ? sansCoupee : documents;
  const { seances, tronque } = grouperParSeance(complets, CONSEIL_SEANCES_LIMITE);
  return { seances, total: complets.length, tronque: tronque || auPlafond };
}

export interface CommuneConseilCible {
  inseeCode: string;
  name: string;
  /** True when the commune is in the trial: the form accepts its reports. */
  ouverte: boolean;
}

/** The commune a report form is opened for, or null when the code names none. */
export async function getCommuneConseilCible(
  inseeCode: string
): Promise<CommuneConseilCible | null> {
  "use cache";
  cacheLife("synced");
  cacheTag("territoires", `territoire:${inseeCode}`);

  const commune = await db.commune.findUnique({
    where: { id: inseeCode },
    select: { id: true, name: true, population: true, departmentCode: true },
  });
  if (!commune) return null;
  return {
    inseeCode: commune.id,
    name: commune.name,
    ouverte:
      (commune.population ?? 0) >= CONSEIL_PAGE_MIN_POPULATION &&
      aUneMairie(commune.departmentCode),
  };
}
