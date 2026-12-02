import { Card } from "@/components/ui/card";
import { formatDate } from "@/lib/utils";
import { VeilleActions } from "./VeilleActions";

export interface BrouillonVeilleData {
  id: string;
  territoryType: string;
  territoryCode: string | null;
  occurredOn: Date;
  sourceLabel: string;
  sourceUrl: string;
  /** Sentence of the event, null when its fields no longer match its schema. */
  phrase: string | null;
  territoire: { nom: string; href: string } | null;
  /** Review route of another queue. With it, the territory is not corrected from the card. */
  endpoint?: string;
}

function hote(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "adresse illisible";
  }
}

/** One draft of the watch: what it says, where it comes from, and what to do with it. */
export function BrouillonVeille({ brouillon: b }: { brouillon: BrouillonVeilleData }) {
  return (
    <Card className="space-y-3 p-5">
      <p className="text-sm text-muted-foreground">
        {b.territoire ? (
          <a
            href={b.territoire.href}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center font-semibold text-foreground underline"
          >
            {b.territoire.nom}
          </a>
        ) : (
          <span className="font-semibold text-foreground">Territoire inconnu</span>
        )}{" "}
        <span className="tabular-nums">
          ({b.territoryType} {b.territoryCode})
        </span>
        , fait daté du {formatDate(b.occurredOn)}
      </p>
      <h2 className="font-semibold">{b.phrase ?? "Contenu illisible : à rejeter."}</h2>
      <a
        href={b.sourceUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-11 items-center text-sm text-primary underline [overflow-wrap:anywhere]"
      >
        Ouvrir la source : {b.sourceLabel} ({hote(b.sourceUrl)}, nouvel onglet)
      </a>
      <VeilleActions
        id={b.id}
        territoire={
          b.endpoint ? null : b.territoryCode ? `${b.territoryType}:${b.territoryCode}` : ""
        }
        publiable={b.phrase !== null}
        {...(b.endpoint && { endpoint: b.endpoint })}
      />
    </Card>
  );
}
