"use client";

import { BulkActionBar, BulkActionButton } from "@/components/admin/bulk/BulkSelection";
import { setFactcheckStatusBulk } from "../actions";

export interface FactcheckBulkRow {
  id: string;
  publicationStatus: string;
  pendingVerdict: boolean;
}

/**
 * The batch actions of the fact-check list. Both act on drafts only: the server refuses anything
 * else, so a published or rejected row ticked by "tout cocher" is simply not counted.
 */
export function FactcheckBulkBar({ rows }: { rows: FactcheckBulkRow[] }) {
  const byId = new Map(rows.map((row) => [row.id, row]));
  return (
    <BulkActionBar>
      <BulkActionButton
        label={(count) => `Publier ${count}`}
        confirmTitle={(count) =>
          count > 1 ? `Publier ces ${count} fact-checks ?` : "Publier ce fact-check ?"
        }
        confirmDescription={(count) =>
          count > 1
            ? "Seuls ceux des rédactions retenues par Poligraph apparaîtront sur le site et sur les fiches des personnes mentionnées. Seuls les brouillons qui ont le verdict de leur rédaction sont comptés."
            : "Il n'apparaîtra sur le site et sur les fiches des personnes mentionnées que si sa rédaction est retenue par Poligraph."
        }
        eligible={(id) => {
          const row = byId.get(id);
          return Boolean(row && row.publicationStatus === "DRAFT" && !row.pendingVerdict);
        }}
        action={(ids) => setFactcheckStatusBulk({ ids, status: "PUBLISHED" })}
      />
      <BulkActionButton
        variant="destructive"
        label={(count) => `Rejeter ${count}`}
        confirmTitle={(count) =>
          count > 1 ? `Rejeter ces ${count} fact-checks ?` : "Rejeter ce fact-check ?"
        }
        confirmDescription={(count) =>
          count > 1
            ? "Seuls les brouillons sont comptés. Ils restent en base avec le statut Rejeté, la synchronisation ne les republie pas, et chacun peut être rétabli avec son sélecteur de statut."
            : "Il reste en base avec le statut Rejeté, la synchronisation ne le republie pas, et il peut être rétabli avec son sélecteur de statut."
        }
        eligible={(id) => byId.get(id)?.publicationStatus === "DRAFT"}
        action={(ids) => setFactcheckStatusBulk({ ids, status: "REJECTED" })}
      />
    </BulkActionBar>
  );
}
