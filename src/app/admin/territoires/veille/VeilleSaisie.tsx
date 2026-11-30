"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DEPARTMENTS } from "@/config/departments";
import { REGIONS } from "@/config/regions";

const SELECT = "h-11 w-full min-w-0 rounded-md border bg-background px-2 text-sm";
const CHAMP = "min-w-0 flex-1 basis-56 space-y-1.5";

/**
 * A person records an event read on an official site. It lands in the queue below as a draft,
 * through the same checks as the routine. API errors show in the form.
 */
export function VeilleSaisie({ aujourdhui }: { aujourdhui: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ erreur: boolean; texte: string } | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const champ = (name: string) => String(data.get(name) ?? "").trim();
    const [territoryType, territoryCode] = champ("territoire").split(":");
    const type = champ("type");
    const body = {
      territoryType,
      territoryCode,
      occurredOn: champ("occurredOn"),
      sourceUrl: champ("sourceUrl"),
      sourceLabel: champ("sourceLabel"),
      evenement:
        type === "BUDGET_ADOPTE" ? { type, exercice: Number(champ("exercice")) } : { type },
    };
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/admin/territoires/veille", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage({ erreur: true, texte: json.error ?? `Erreur ${res.status}` });
        return;
      }
      form.reset();
      setMessage({ erreur: false, texte: "Brouillon ajouté à la file." });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <div className={CHAMP}>
          <Label htmlFor="saisie-territoire">Territoire</Label>
          <select id="saisie-territoire" name="territoire" required className={SELECT}>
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
        <div className={CHAMP}>
          <Label htmlFor="saisie-type">Fait</Label>
          <select id="saisie-type" name="type" required className={SELECT}>
            <option value="SEANCE_CONSEIL">Séance publique du conseil</option>
            <option value="BUDGET_ADOPTE">Budget primitif adopté</option>
          </select>
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <div className={CHAMP}>
          <Label htmlFor="saisie-date">Date du fait</Label>
          <Input
            id="saisie-date"
            name="occurredOn"
            type="date"
            max={aujourdhui}
            required
            className="h-11"
          />
        </div>
        <div className={CHAMP}>
          <Label htmlFor="saisie-exercice">Exercice (budget seulement)</Label>
          <Input
            id="saisie-exercice"
            name="exercice"
            type="number"
            min={2020}
            max={2100}
            inputMode="numeric"
            className="h-11"
          />
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <div className={CHAMP}>
          <Label htmlFor="saisie-url">Adresse de la page lue</Label>
          <Input
            id="saisie-url"
            name="sourceUrl"
            type="url"
            placeholder="https://"
            maxLength={500}
            required
            className="h-11"
          />
        </div>
        <div className={CHAMP}>
          <Label htmlFor="saisie-source">Nom de la source</Label>
          <Input
            id="saisie-source"
            name="sourceLabel"
            placeholder="Département de la Meuse"
            maxLength={120}
            required
            className="h-11"
          />
        </div>
      </div>
      <Button type="submit" disabled={busy} className="h-11">
        Ajouter en brouillon
      </Button>
      {message && (
        <p
          role={message.erreur ? "alert" : "status"}
          className={message.erreur ? "text-sm text-destructive" : "text-sm font-semibold"}
        >
          {message.texte}
        </p>
      )}
    </form>
  );
}
