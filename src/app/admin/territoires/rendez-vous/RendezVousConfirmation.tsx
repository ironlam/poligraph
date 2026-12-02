"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const CHAMP = "min-w-0 flex-1 basis-56 space-y-1.5";

/** A press article says the meeting took place: its address and the name of who read it. */
export function RendezVousConfirmation({ id }: { id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const champ = (name: string) => String(data.get(name) ?? "").trim();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/territoires/rendez-vous/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CONFIRMER",
          presseUrl: champ("presseUrl"),
          reviewedBy: champ("reviewedBy"),
        }),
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
    <form onSubmit={onSubmit} className="space-y-2">
      <div className="flex flex-wrap items-end gap-2">
        <div className={CHAMP}>
          <Label htmlFor={`presse-${id}`}>Article qui rapporte sa tenue</Label>
          <Input
            id={`presse-${id}`}
            name="presseUrl"
            type="url"
            placeholder="https://"
            maxLength={500}
            required
            className="h-11"
          />
        </div>
        <div className={CHAMP}>
          <Label htmlFor={`relu-${id}`}>Relu par (nom)</Label>
          <Input id={`relu-${id}`} name="reviewedBy" maxLength={100} required className="h-11" />
        </div>
        <Button type="submit" disabled={busy} className="h-11">
          Confirmer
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
