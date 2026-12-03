import Link from "next/link";
import { notFound } from "next/navigation";
import { getFinancialContextReview } from "@/lib/data/factcheck-financial-review";
import { FinancialContextReview } from "@/components/admin/FinancialContextReview";

export default async function FinancialContextReviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const review = await getFinancialContextReview(id);
  if (!review) notFound();
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link
        href="/admin/factchecks"
        className="inline-flex min-h-11 items-center text-primary hover:underline"
      >
        Retour aux fact-checks
      </Link>
      <header>
        <h1 className="font-display text-2xl font-bold">Références HATVP du fact-check</h1>
        <h2 className="mt-3 font-semibold">{review.title}</h2>
        <blockquote className="mt-3 border-l-4 pl-4">{review.claimText}</blockquote>
        <a
          href={review.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center text-primary underline"
        >
          Lire le fact-check original (nouvel onglet)
        </a>
      </header>
      <p className="text-sm text-muted-foreground">
        Choisissez la personne dont les finances sont discutées, puis les documents qui apportent un
        contexte pertinent. La validation du thème ne suffit pas. Aucun montant ni changement
        d’indexation ne sera publié.
      </p>
      <FinancialContextReview
        factCheckId={review.id}
        claimText={review.claimText}
        subjects={review.subjects}
      />
    </div>
  );
}
