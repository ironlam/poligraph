"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  CONSEIL_DOCUMENT_AIDES,
  CONSEIL_DOCUMENT_LABELS,
  CONSEIL_DOCUMENTS,
  CONSEIL_SEANCE_DATE_MIN,
  type ConseilDocument,
} from "@/config/conseil-municipal";

type Status = "idle" | "sending" | "sent" | "error";

const VIDE: Record<ConseilDocument, string> = {
  ORDRE_DU_JOUR: "",
  LISTE_DELIBERATIONS: "",
  PROCES_VERBAL: "",
  VIDEO: "",
};

/**
 * Structured report: one session date and up to one link per kind of document. No free text.
 * The server checks everything again (schema, dates, commune, caps); this form only helps.
 */
export function ConseilSignalementForm({
  commune,
  aujourdhui,
}: {
  commune: string;
  aujourdhui: string;
}) {
  const [seance, setSeance] = useState("");
  const [liens, setLiens] = useState<Record<ConseilDocument, string>>(VIDE);
  const [website, setWebsite] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState("");
  const [resultat, setResultat] = useState<{ crees: number; connus: number } | null>(null);
  const confirmationRef = useRef<HTMLDivElement>(null);
  const afficheLe = useRef<number>(0);

  useEffect(() => {
    afficheLe.current = Date.now();
  }, []);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === "sending") return;
    if (!CONSEIL_DOCUMENTS.some((d) => liens[d].trim())) {
      setError("Indiquez au moins un lien vers un document de la séance.");
      setStatus("error");
      return;
    }
    setStatus("sending");
    setError("");
    try {
      const response = await fetch("/api/feedback/conseil", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          commune,
          seance,
          documents: Object.fromEntries(
            CONSEIL_DOCUMENTS.map((d) => [d, liens[d].trim() || undefined])
          ),
          website,
          delaiMs: afficheLe.current ? Date.now() - afficheLe.current : 0,
        }),
      });
      const body = (await response.json().catch(() => null)) as {
        error?: string;
        crees?: number;
        connus?: number;
      } | null;
      if (response.status === 429) {
        throw new Error(
          "Vous avez envoyé plusieurs signalements à la suite. Réessayez dans une heure."
        );
      }
      if (!response.ok) {
        throw new Error(
          body?.error && body.error !== "Validation error"
            ? body.error
            : "Vérifiez les champs : chaque lien doit commencer par https:// et mener au document."
        );
      }
      setResultat({ crees: body?.crees ?? 0, connus: body?.connus ?? 0 });
      setStatus("sent");
      requestAnimationFrame(() => confirmationRef.current?.focus());
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "L'envoi a échoué. Réessayez dans quelques minutes."
      );
      setStatus("error");
    }
  }

  if (status === "sent") {
    const dejaConnus = resultat && resultat.crees === 0 && resultat.connus > 0;
    return (
      <div
        ref={confirmationRef}
        tabIndex={-1}
        role="status"
        className="rounded-lg border bg-card p-6 outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <h2 className="mb-2 title-card">Merci, votre signalement est bien reçu</h2>
        <p className="text-muted-foreground">
          {dejaConnus
            ? "Ces liens nous avaient déjà été signalés : ils sont en cours de vérification ou déjà publiés."
            : "L'équipe vérifie chaque lien avant de le publier sur la page du conseil municipal."}
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      <div className="space-y-2">
        <Label htmlFor="conseil-seance">Date de la séance</Label>
        <Input
          id="conseil-seance"
          name="seance"
          type="date"
          required
          min={CONSEIL_SEANCE_DATE_MIN}
          className="h-11 w-auto"
          value={seance}
          onChange={(e) => setSeance(e.target.value)}
          aria-describedby="conseil-seance-aide"
        />
        <p id="conseil-seance-aide" className="text-sm text-muted-foreground">
          Le jour où le conseil s{"'"}est réuni. Une date à venir n{"'"}est acceptée que pour un
          ordre du jour. Aujourd{"'"}hui : {aujourdhui.split("-").reverse().join("/")}.
        </p>
      </div>

      <fieldset className="space-y-4">
        <legend className="mb-1 text-sm font-medium">Liens vers les documents (au moins un)</legend>
        {CONSEIL_DOCUMENTS.map((doc) => (
          <div key={doc} className="space-y-1.5">
            <Label htmlFor={`conseil-${doc}`}>{CONSEIL_DOCUMENT_LABELS[doc]}</Label>
            <Input
              id={`conseil-${doc}`}
              name={doc}
              type="url"
              inputMode="url"
              placeholder="https://"
              maxLength={500}
              pattern="https://.+"
              className="h-11"
              value={liens[doc]}
              onChange={(e) => setLiens((prev) => ({ ...prev, [doc]: e.target.value }))}
              aria-describedby={`conseil-${doc}-aide`}
            />
            <p id={`conseil-${doc}-aide`} className="text-sm text-muted-foreground">
              {CONSEIL_DOCUMENT_AIDES[doc]}
            </p>
          </div>
        ))}
      </fieldset>

      {/* Trap field: off screen and out of the tab order, a robot fills it, a person does not. */}
      <div aria-hidden="true" className="absolute left-[-9999px] h-0 w-0 overflow-hidden">
        <label>
          Ne pas remplir
          <input
            type="text"
            name="website"
            tabIndex={-1}
            autoComplete="off"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
          />
        </label>
      </div>

      {status === "error" && (
        <p
          role="alert"
          className="rounded-md border border-destructive/40 px-3 py-2 text-sm text-destructive"
        >
          {error}
        </p>
      )}

      <Button type="submit" size="lg" className="min-h-11" disabled={status === "sending"}>
        {status === "sending" ? "Envoi en cours…" : "Envoyer le signalement"}
      </Button>
    </form>
  );
}
