"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface TeamPhotoFormProps {
  politicianId: string;
}

/** Today in Paris, YYYY-MM-DD: the default day of the agreement and the latest one accepted. */
function todayInParis(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());
}

/**
 * Upload of a portrait sent by a candidate's team. The photographer is credited under the photo;
 * the day and place of the written agreement are kept in the audit log as proof.
 */
export function TeamPhotoForm({ politicianId }: TeamPhotoFormProps) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");
    setSaved(false);
    try {
      const response = await fetch(`/api/admin/politiques/${politicianId}/photo-equipe`, {
        method: "POST",
        body: new FormData(event.currentTarget),
      });
      const data = (await response.json().catch(() => ({}))) as {
        error?: string;
        issues?: Array<{ message: string }>;
      };
      if (!response.ok) {
        const detail = data.issues?.map((i) => i.message).join(", ");
        throw new Error(detail ? `${data.error} : ${detail}` : data.error || "Envoi refusé");
      }
      formRef.current?.reset();
      setSaved(true);
      setOpen(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur inconnue");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mt-6 border-t pt-4">
      {saved && (
        <p role="status" aria-live="polite" className="mb-3 text-sm text-muted-foreground">
          Portrait enregistré avec son crédit.
        </p>
      )}
      {!open ? (
        <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
          Portrait transmis par l{"'"}équipe
        </Button>
      ) : (
        <form ref={formRef} onSubmit={handleSubmit} className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Seulement avec l{"'"}accord écrit de l{"'"}équipe et le nom du photographe. JPEG, PNG ou
            WebP, 400 pixels de large au minimum, 4 Mo au maximum.
          </p>
          <div>
            <Label htmlFor="team-photo-file">Fichier</Label>
            <Input
              id="team-photo-file"
              name="file"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              required
            />
          </div>
          <div>
            <Label htmlFor="team-photo-photographer">Photographe (crédité sous la photo)</Label>
            <Input
              id="team-photo-photographer"
              name="photographer"
              required
              minLength={2}
              maxLength={120}
            />
          </div>
          <div>
            <Label htmlFor="team-photo-date">Date de l{"'"}accord écrit</Label>
            <Input
              id="team-photo-date"
              name="agreementDate"
              type="date"
              required
              defaultValue={todayInParis()}
              max={todayInParis()}
            />
          </div>
          <div>
            <Label htmlFor="team-photo-reference">Où retrouver l{"'"}accord</Label>
            <Input
              id="team-photo-reference"
              name="agreementReference"
              required
              minLength={5}
              maxLength={300}
              placeholder="Courriel de presse@… du 05/01/2027"
              aria-describedby={error ? "team-photo-error" : undefined}
            />
          </div>
          {error && (
            <p id="team-photo-error" role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex items-center gap-3">
            <Button type="submit" size="sm" disabled={loading}>
              {loading ? "Envoi..." : "Enregistrer le portrait"}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={loading}
              onClick={() => {
                setOpen(false);
                setError("");
              }}
            >
              Annuler
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
