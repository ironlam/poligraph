"use client";

import { BulkActionBar, BulkActionButton } from "@/components/admin/bulk/BulkSelection";
import { markNoChangeBatchAction } from "./actions";

export function NoChangeBatchBar() {
  return (
    <BulkActionBar>
      <BulkActionButton
        label={(count) => `Rien de neuf pour ${count}`}
        confirmTitle={(count) =>
          count > 1
            ? `Enregistrer « Rien de neuf » pour ces ${count} affaires ?`
            : "Enregistrer « Rien de neuf » pour cette affaire ?"
        }
        confirmDescription={(count) =>
          `La prochaine revue est recalée sur la cadence, ou le suivi se termine pour une affaire close dont le délai de recours est passé. Le contenu publié ${count > 1 ? "des affaires" : "de l'affaire"} ne change pas.`
        }
        action={(ids) => markNoChangeBatchAction({ ids })}
      />
    </BulkActionBar>
  );
}
