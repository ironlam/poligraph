"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RENDEZ_VOUS_LABEL } from "@/lib/territoires/evenements";

const SELECT = "h-11 w-full min-w-0 rounded-md border bg-background px-2 text-sm";
const CHAMP = "min-w-0 flex-1 basis-56 space-y-1.5";

/**
 * A person records a public meeting read on the official site of a campaign: who, where, when,
 * which kind, and the page that announces it. It lands in the queue below as a draft.
 */
export function RendezVousSaisie({ candidats }: { candidats: { id: string; nom: string }[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ erreur: boolean; texte: string } | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const body = Object.fromEntries(
      [...new FormData(form)].map(([cle, valeur]) => [cle, String(valeur).trim()])
    );
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/admin/territoires/rendez-vous", {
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
          <Label htmlFor="rdv-candidat">Candidat</Label>
          <select id="rdv-candidat" name="candidacyId" required className={SELECT}>
            {candidats.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nom}
              </option>
            ))}
          </select>
        </div>
        <div className={CHAMP}>
          <Label htmlFor="rdv-forme">Forme</Label>
          <select id="rdv-forme" name="forme" required className={SELECT}>
            {Object.entries(RENDEZ_VOUS_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label.nom}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <div className={CHAMP}>
          <Label htmlFor="rdv-commune">Commune (nom exact ou code INSEE)</Label>
          <Input id="rdv-commune" name="commune" maxLength={120} required className="h-11" />
        </div>
        <div className={CHAMP}>
          <Label htmlFor="rdv-date">Date du rendez-vous</Label>
          <Input id="rdv-date" name="occurredOn" type="date" required className="h-11" />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="rdv-url">Adresse de la page qui l&apos;annonce</Label>
        <Input
          id="rdv-url"
          name="sourceUrl"
          type="url"
          placeholder="https://"
          maxLength={500}
          required
          className="h-11"
        />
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
