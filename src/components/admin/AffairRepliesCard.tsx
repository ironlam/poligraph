"use client";

import { useId, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatDate } from "@/lib/utils";

type AdminReply = {
  id: string;
  author: string;
  text: string;
  receivedAt: string | null;
  publishedAt: string | null;
  version: number;
};

function localDateTime(value: string) {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function ReplyForm({
  affairId,
  reply,
  publicAffair,
}: {
  affairId: string;
  reply?: AdminReply;
  publicAffair: boolean;
}) {
  const uid = useId();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<{ error: boolean; message: string } | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form, (event.nativeEvent as SubmitEvent).submitter);
    setPending(true);
    setFeedback(null);

    try {
      const received = String(values.get("receivedAt") ?? "");
      const savedReceipt = reply?.receivedAt ?? null;
      const fields = {
        author: String(values.get("author") ?? ""),
        text: String(values.get("text") ?? ""),
        receivedAt:
          savedReceipt && received === localDateTime(savedReceipt)
            ? savedReceipt
            : received
              ? new Date(received).toISOString()
              : null,
      };
      const action = values.get("action") === "publish" ? "publish" : "save";
      const payload = reply
        ? { ...fields, replyId: reply.id, version: reply.version, action }
        : fields;
      const response = await fetch(`/api/admin/affaires/${affairId}/droits-de-reponse`, {
        method: reply ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.error ?? "La réponse n’a pas pu être enregistrée.");
      }

      if (!reply) form.reset();
      setFeedback({ error: false, message: reply ? "Réponse enregistrée." : "Brouillon créé." });
      router.refresh();
    } catch (error) {
      setFeedback({
        error: true,
        message: error instanceof Error ? error.message : "La réponse n’a pas pu être enregistrée.",
      });
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="space-y-4" onSubmit={submit}>
      <fieldset disabled={pending} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor={`${uid}-author`}>Nom affiché</Label>
            <Input
              id={`${uid}-author`}
              name="author"
              defaultValue={reply?.author}
              maxLength={200}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${uid}-received`}>Réception (heure locale, facultatif)</Label>
            <Input
              id={`${uid}-received`}
              name="receivedAt"
              type="datetime-local"
              defaultValue={reply?.receivedAt ? localDateTime(reply.receivedAt) : undefined}
              suppressHydrationWarning
            />
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${uid}-text`}>Texte autorisé à la publication</Label>
          <Textarea
            id={`${uid}-text`}
            name="text"
            defaultValue={reply?.text}
            rows={7}
            maxLength={32000}
            required
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="submit"
            name="action"
            value="save"
            variant={reply?.publishedAt ? "default" : "outline"}
            className="min-h-11"
          >
            {reply?.publishedAt ? "Mettre à jour la réponse publique" : "Enregistrer le brouillon"}
          </Button>
          {reply && !reply.publishedAt && publicAffair && (
            <Button type="submit" name="action" value="publish" className="min-h-11">
              Publier le droit de réponse
            </Button>
          )}
        </div>
      </fieldset>
      {feedback && (
        <p
          role={feedback.error ? "alert" : "status"}
          className={feedback.error ? "text-sm text-destructive" : "text-sm text-muted-foreground"}
        >
          {feedback.message}
        </p>
      )}
    </form>
  );
}

export function AffairRepliesCard({
  affairId,
  publicUrl,
  publicAffair,
  replies,
}: {
  affairId: string;
  publicUrl: string;
  publicAffair: boolean;
  replies: AdminReply[];
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Droits de réponse</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {replies.map((reply) => (
          <details key={reply.id} className="rounded-md border px-4">
            <summary className="cursor-pointer py-3 font-medium">
              {reply.author} ·{" "}
              {reply.publishedAt ? `Publié le ${formatDate(reply.publishedAt)}` : "Brouillon"}
            </summary>
            <div className="space-y-3 pb-4">
              {reply.publishedAt && publicAffair && (
                <a
                  className="link-inline inline-flex min-h-11 items-center"
                  href={`${publicUrl}#droit-de-reponse-${reply.id}`}
                >
                  Voir le droit de réponse publié
                </a>
              )}
              <ReplyForm
                key={reply.version}
                affairId={affairId}
                reply={reply}
                publicAffair={publicAffair}
              />
            </div>
          </details>
        ))}
        <details className="rounded-md border px-4">
          <summary className="cursor-pointer py-3 font-medium">Ajouter un droit de réponse</summary>
          <div className="pb-4">
            <ReplyForm affairId={affairId} publicAffair={publicAffair} />
          </div>
        </details>
      </CardContent>
    </Card>
  );
}
