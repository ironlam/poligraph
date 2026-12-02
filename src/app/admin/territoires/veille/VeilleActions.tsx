"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DEPARTMENTS } from "@/config/departments";
import { REGIONS } from "@/config/regions";
import { VEILLE_MOTIFS_REJET } from "@/lib/security/schemas/veille-relecture";

const SELECT = "h-11 w-full min-w-0 rounded-md border bg-background px-2 text-sm";
const CHAMP = "min-w-0 flex-1 basis-56 space-y-1.5";

/** Territory, publication and rejection of one draft of the watch. API errors show in the form. */
export function VeilleActions({
  id,
  territoire,
  publiable,
  endpoint = "/api/admin/territoires/veille",
}: {
  id: string;
  /** "DEP:29" or "REG:53", the value of the territory list. Null: the territory is not corrected here. */
  territoire: string | null;
  publiable: boolean;
  /** Review route the form posts to, without the id. */
  endpoint?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const data = new FormData(event.currentTarget);
    const champ = (name: string) => String(data.get(name) ?? "").trim();
    const action = submitter?.value;
    const [territoryType, territoryCode] = champ("territoire").split(":");
    const body =
      action === "RATTACHER"
        ? { action, territoryType, territoryCode }
        : action === "PUBLIER"
          ? { action, reviewedBy: champ("reviewedBy") }
          : { action, motif: champ("motif"), detail: champ("detail") || undefined };
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`${endpoint}/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error ?? `Erreur ${res.status}`);
        return;
      }
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <div className={CHAMP}>
          <Label htmlFor={`reviewedBy-${id}`}>Relu par (nom)</Label>
          <Input id={`reviewedBy-${id}`} name="reviewedBy" maxLength={100} className="h-11" />
        </div>
        <Button type="submit" value="PUBLIER" disabled={busy || !publiable} className="h-11">
          Publier
        </Button>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <div className={CHAMP}>
          <Label htmlFor={`motif-${id}`}>Motif du rejet</Label>
          <select id={`motif-${id}`} name="motif" className={SELECT}>
            {Object.entries(VEILLE_MOTIFS_REJET).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div className={CHAMP}>
          <Label htmlFor={`detail-${id}`}>Précision (facultative)</Label>
          <Input id={`detail-${id}`} name="detail" maxLength={500} className="h-11" />
        </div>
        <Button type="submit" value="REJETER" disabled={busy} variant="outline" className="h-11">
          Rejeter
        </Button>
      </div>
      {territoire !== null && (
        <div className="flex flex-wrap items-end gap-2">
          <div className={CHAMP}>
            <Label htmlFor={`territoire-${id}`}>Corriger le territoire</Label>
            <select
              id={`territoire-${id}`}
              name="territoire"
              defaultValue={territoire}
              className={SELECT}
            >
              <optgroup label="Départements">
                {Object.entries(DEPARTMENTS).map(([code, d]) => (
                  <option key={code} value={`DEP:${code}`}>
                    {code} {d.name}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Régions">
                {REGIONS.map((r) => (
                  <option key={r.code} value={`REG:${r.code}`}>
                    {r.name}
                  </option>
                ))}
              </optgroup>
            </select>
          </div>
          <Button
            type="submit"
            value="RATTACHER"
            disabled={busy}
            variant="outline"
            className="h-11"
          >
            Rattacher
          </Button>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}
