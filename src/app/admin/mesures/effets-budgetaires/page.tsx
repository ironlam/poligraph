import Link from "next/link";
import { redirect } from "next/navigation";
import { isAuthenticated } from "@/lib/auth";
import { queryBudgetEffectQueue, type BudgetEffectQueueView } from "../_data/budget-effects-query";
import { BudgetEffectReviewList } from "./BudgetEffectReviewList";

export const metadata = {
  title: "Effets budgétaires déclarés (admin)",
  robots: { index: false },
};

const TAB_CLASS =
  "inline-flex min-h-11 items-center rounded border px-3 py-2 text-sm font-medium hover:bg-muted";

export default async function BudgetEffectsAdminPage({
  searchParams,
}: {
  searchParams?: Promise<{ vue?: string | string[]; page?: string | string[] }>;
}) {
  if (!(await isAuthenticated())) redirect("/admin/login");
  const params = await searchParams;
  const view: BudgetEffectQueueView = params?.vue === "validees" ? "validees" : "a-relire";
  const requestedPage = typeof params?.page === "string" ? Number.parseInt(params.page, 10) : 1;
  const queue = await queryBudgetEffectQueue(view, Number.isNaN(requestedPage) ? 1 : requestedPage);
  const pageHref = (page: number) => {
    const query = new URLSearchParams();
    if (view === "validees") query.set("vue", "validees");
    if (page > 1) query.set("page", String(page));
    const suffix = query.toString();
    return suffix
      ? `/admin/mesures/effets-budgetaires?${suffix}`
      : "/admin/mesures/effets-budgetaires";
  };

  return (
    <div className="space-y-6">
      <header>
        <Link
          href="/admin/mesures"
          className="inline-flex min-h-11 items-center text-sm font-bold text-primary underline"
        >
          Retour aux mesures
        </Link>
        <h1 className="font-display text-2xl font-bold tracking-tight">
          Effets budgétaires déclarés
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted-foreground">
          Pour chaque mesure publiée qui cite un montant en euros : ce que le texte annonce pour les
          comptes publics. On qualifie ce qui est écrit, sans estimer ni corriger le chiffre. Rien
          n’est public avant validation.
        </p>
      </header>

      <nav aria-label="Vues" className="flex flex-wrap gap-2">
        <Link
          href="/admin/mesures/effets-budgetaires"
          prefetch={false}
          aria-current={view === "a-relire" ? "page" : undefined}
          className={`${TAB_CLASS} ${view === "a-relire" ? "border-primary text-primary" : "border-border"}`}
        >
          À relire ({queue.pendingCount})
        </Link>
        <Link
          href="/admin/mesures/effets-budgetaires?vue=validees"
          prefetch={false}
          aria-current={view === "validees" ? "page" : undefined}
          className={`${TAB_CLASS} ${view === "validees" ? "border-primary text-primary" : "border-border"}`}
        >
          Validées ({queue.approvedCount})
        </Link>
      </nav>

      {queue.items.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {view === "a-relire"
            ? "Aucune mesure à relire."
            : "Aucune étiquette validée pour le moment."}
        </p>
      ) : (
        <>
          <BudgetEffectReviewList items={queue.items} />
          {queue.pageCount > 1 && (
            <nav aria-label="Pages" className="flex flex-wrap items-center gap-3">
              {queue.page > 1 && (
                <Link href={pageHref(queue.page - 1)} prefetch={false} className={TAB_CLASS}>
                  Page précédente
                </Link>
              )}
              <p className="text-sm text-muted-foreground">
                Page {queue.page} sur {queue.pageCount}
              </p>
              {queue.page < queue.pageCount && (
                <Link href={pageHref(queue.page + 1)} prefetch={false} className={TAB_CLASS}>
                  Page suivante
                </Link>
              )}
            </nav>
          )}
        </>
      )}
    </div>
  );
}
