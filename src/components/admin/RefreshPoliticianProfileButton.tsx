"use client";

import { useId, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

export function RefreshPoliticianProfileButton({ politicianId }: { politicianId: string }) {
  const scopeId = useId();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);

  async function refresh() {
    setPending(true);
    setMessage(null);
    try {
      const response = await fetch("/api/admin/cache/revalidate/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ politicianId }),
      });
      const body = await response.json().catch(() => null);
      if (response.ok && body?.revalidated === true) {
        setMessage({ error: false, text: "Fiche publique rafraîchie." });
      } else {
        setMessage({
          error: true,
          text:
            response.status < 500 && typeof body?.error === "string"
              ? body.error
              : "Le rafraîchissement a échoué. Réessayez.",
        });
      }
    } catch {
      setMessage({ error: true, text: "Vérifiez la connexion et réessayez." });
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-2">
      <p id={scopeId} className="text-sm text-muted-foreground">
        Reconstruit uniquement cette fiche publique et actualise ses vues associées.
      </p>
      <Button
        variant="outline"
        type="button"
        className="min-h-11"
        aria-describedby={scopeId}
        onClick={refresh}
        disabled={pending}
      >
        <RefreshCw aria-hidden="true" />
        {pending ? "Rafraîchissement en cours…" : "Rafraîchir cette fiche"}
      </Button>
      <p role="status" className={message?.error ? "text-sm text-destructive" : "text-sm"}>
        {pending ? "Recalcul de la fiche publique en cours." : message?.text}
      </p>
    </div>
  );
}
