import type { AffairStatus, Involvement } from "@/types";
import { getAttributedAffairStatus } from "@/config/certainty";
import { AFFAIR_STATUS_LABELS, AFFAIR_STATUS_COLORS, INVOLVEMENT_LABELS } from "@/config/labels";
import { Badge } from "@/components/ui/badge";

/** Ne jamais présenter la décision d'un tiers comme le statut de la personnalité citée. */
export function AffairProcedureStatus({
  status,
  involvement,
}: {
  status: AffairStatus;
  involvement: Involvement;
}) {
  if (getAttributedAffairStatus({ status, involvement })) {
    return <Badge className={AFFAIR_STATUS_COLORS[status]}>{AFFAIR_STATUS_LABELS[status]}</Badge>;
  }

  return (
    <div className="space-y-1">
      <Badge variant="outline">{INVOLVEMENT_LABELS[involvement]}</Badge>
      <p className="text-xs text-muted-foreground">
        Statut du dossier (tiers) : {AFFAIR_STATUS_LABELS[status]}
      </p>
      <p className="text-xs text-muted-foreground">
        Aucun statut judiciaire personnel attribué à cette personnalité.
      </p>
    </div>
  );
}
