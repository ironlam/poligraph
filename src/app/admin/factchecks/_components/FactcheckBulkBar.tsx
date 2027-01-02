"use client";

import { BulkActionBar, BulkActionButton } from "@/components/admin/bulk/BulkSelection";
import { setFactcheckStatusBulk } from "../actions";

export interface FactcheckBulkRow {
  id: string;
  publicationStatus: string;
  pendingVerdict: boolean;
}

/** The batch actions of the fact-check list: publish what is ready, reject what is off-topic. */
export function FactcheckBulkBar({ rows }: { rows: FactcheckBulkRow[] }) {
  const byId = new Map(rows.map((row) => [row.id, row]));
  return (
    <BulkActionBar>
      <BulkActionButton
        label={(count) => `Publier ${count}`}
        confirmTitle={(count) =>
          count > 1 ? `Publier ces ${count} fact-checks ?` : "Publier ce fact-check ?"
        }
        confirmDescription="Seuls ceux des rédactions retenues par Poligraph apparaîtront sur le site et sur les fiches des personnes mentionnées. Les lignes sans verdict de la rédaction ne sont pas comptées."
        eligible={(id) => {
          const row = byId.get(id);
          return Boolean(row && !row.pendingVerdict && row.publicationStatus !== "PUBLISHED");
        }}
        action={(ids) => setFactcheckStatusBulk({ ids, status: "PUBLISHED" })}
      />
      <BulkActionButton
        variant="destructive"
        label={(count) => `Rejeter ${count}`}
        confirmTitle={(count) =>
          count > 1 ? `Rejeter ces ${count} fact-checks ?` : "Rejeter ce fact-check ?"
        }
        confirmDescription="Ils restent en base avec le statut Rejeté et ne seront plus proposés. La synchronisation ne les republie pas. Chaque ligne peut être rétablie avec son sélecteur de statut."
        eligible={(id) => byId.get(id)?.publicationStatus !== "REJECTED"}
        action={(ids) => setFactcheckStatusBulk({ ids, status: "REJECTED" })}
      />
    </BulkActionBar>
  );
}
