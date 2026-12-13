import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { getPublicAffairForReplies, getPublishedAffairReplies } from "@/lib/data/affair-replies";
import { formatDate } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Droit de réponse",
  robots: { index: false, follow: true },
};

interface PageProps {
  params: Promise<{ slug: string }>;
}

export default async function AffairRepliesPage({ params }: PageProps) {
  const { slug } = await params;
  const affair = await getPublicAffairForReplies(slug);
  if (!affair) notFound();

  const affairHref = `/affaires/${affair.slug}`;
  if (slug !== affair.slug) permanentRedirect(`${affairHref}/droits-de-reponse`);

  const replies = await getPublishedAffairReplies(affair.id);
  if (replies.length === 0) notFound();

  const heading = replies.length === 1 ? "Droit de réponse" : "Droits de réponse";
  return (
    <div className="container mx-auto max-w-3xl px-4 py-8">
      <Link href={affairHref} className="link-inline inline-flex min-h-11 items-center">
        Retour à la fiche de l’affaire
      </Link>
      <h1 className="mt-4 text-3xl font-bold">{heading}</h1>
      <p className="mt-2 text-muted-foreground">{affair.title}</p>
      <div className="mt-6 space-y-4">
        {replies.map((reply) => (
          <Card key={reply.id}>
            <CardContent>
              <article id={`droit-de-reponse-${reply.id}`} className="scroll-mt-24 space-y-3">
                <header>
                  <h2 className="font-semibold">{reply.author}</h2>
                  {reply.publishedAt && (
                    <p className="text-sm text-muted-foreground">
                      Publié le{" "}
                      <time dateTime={reply.publishedAt.toISOString()}>
                        {formatDate(reply.publishedAt)}
                      </time>
                    </p>
                  )}
                </header>
                <div className="whitespace-pre-wrap break-words leading-relaxed">{reply.text}</div>
              </article>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
