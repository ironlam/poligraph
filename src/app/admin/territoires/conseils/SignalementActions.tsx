"use client";

import { useState, useTransition, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CONSEIL_MOTIFS_REJET } from "@/config/conseil-municipal";
import { traiterSignalementConseilAction } from "./actions";

const SELECT = "h-11 w-full min-w-0 rounded-md border bg-background px-2 text-sm";
const CHAMP = "min-w-0 flex-1 basis-56 space-y-1.5";

/** Publication or rejection of one reported document. Errors show in the form. */
export function SignalementActions({ id }: { id: string }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const data = new FormData(event.currentTarget);
    const champ = (name: string) => String(data.get(name) ?? "").trim();
    const input =
      submitter?.value === "PUBLIER"
        ? { id, action: "PUBLIER", reviewedBy: champ("reviewedBy") }
        : { id, action: "REJETER", motif: champ("motif"), detail: champ("detail") || undefined };
    setError(null);
    startTransition(async () => {
      // An expired session or a network failure rejects: shown here, the queue stays usable.
      try {
        const result = await traiterSignalementConseilAction(input);
        if (!result.ok) setError(result.message);
      } catch {
        setError("L'action n'a pas abouti. Rechargez la page puis réessayez.");
      }
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <div className={CHAMP}>
          <Label htmlFor={`reviewedBy-${id}`}>Relu par (nom)</Label>
          <Input id={`reviewedBy-${id}`} name="reviewedBy" maxLength={100} className="h-11" />
        </div>
        <Button type="submit" value="PUBLIER" disabled={pending} className="h-11">
          Publier
        </Button>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <div className={CHAMP}>
          <Label htmlFor={`motif-${id}`}>Motif du rejet</Label>
          <select id={`motif-${id}`} name="motif" className={SELECT}>
            {Object.entries(CONSEIL_MOTIFS_REJET).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div className={CHAMP}>
          <Label htmlFor={`detail-${id}`}>Précision (facultatif)</Label>
          <Input id={`detail-${id}`} name="detail" maxLength={500} className="h-11" />
        </div>
        <Button type="submit" value="REJETER" variant="outline" disabled={pending} className="h-11">
          Rejeter
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}
