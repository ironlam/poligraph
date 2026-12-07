import Link from "next/link";
import { getCourtRegister, getFinancialProceedings } from "@/lib/budget/court-directory";
import { institutionType, noticeTopics, type CourtNotice } from "@/lib/budget/court-register";
import { dateLabel, euros, matchesBudgetQuery } from "@/lib/budget/explorer";
import { getAffairStatusLabel } from "@/config/labels";
import { BUDGET_PATH } from "@/config/budget-navigation";

const path = BUDGET_PATH + "/points-de-vigilance";
const link = "text-link underline underline-offset-2";
const control = "mt-1 block min-h-11 w-full rounded-md border bg-background px-2";
const button = "min-h-11 rounded-md border px-4 font-semibold";
export type DirectoryParams = {
  vue?: string;
  recherche?: string;
  document?: string;
  sujet?: string;
  juridiction?: string;
  signal?: string;
  source?: string;
  parti?: string;
  organisme?: string;
  page?: string;
};
const scalar = (value: unknown) => (typeof value === "string" ? value : "");

function href(params: DirectoryParams) {
  const values = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (typeof v === "string" && v) values.set(k, v);
  return path + "?" + values + "#registre";
}
function matchesSignal(r: CourtNotice, signal: string) {
  switch (signal) {
    case "Tous":
      return true;
    case "Préjudice":
      return r.findings.some((f) => f.type.startsWith("Préjudice"));
    case "Déficit":
      return r.findings.some((f) => f.type === "Déficit constaté");
    case "Recommandation":
      return r.recommendations.length > 0;
    default:
      return r.findings.length > 0 || r.recommendations.length > 0;
  }
}
function select(label: string, name: string, value: string, values: string[], empty: string) {
  return (
    <label className="text-sm font-semibold">
      {label}
      <select name={name} defaultValue={value} className={control}>
        <option value="">{empty}</option>
        {values.map((v) => (
          <option key={v}>{v}</option>
        ))}
      </select>
    </label>
  );
}
async function Proceedings({
  params,
  notices,
}: {
  params: DirectoryParams;
  notices: CourtNotice[];
}) {
  const query = scalar(params.recherche);
  const party = scalar(params.parti);
  const source = scalar(params.source);
  const notice = notices.find((r) => r.url === source);
  const documents = notice ? [notice.url, ...notice.documents] : [];
  let cases: Awaited<ReturnType<typeof getFinancialProceedings>>;
  try {
    cases = await getFinancialProceedings(source ? documents : undefined);
  } catch {
    return (
      <p>
        Les fiches nominatives sont momentanément indisponibles.{" "}
        <Link className={link} href="/affaires">
          Ouvrir la rubrique Affaires
        </Link>
      </p>
    );
  }
  const primary = new Map(
    notices.flatMap((r) => [r.url, ...r.documents].map((url) => [url, r] as const))
  );
  const linked = (c: (typeof cases)[number]) => [
    ...new Set(c.sources.flatMap((s) => (primary.get(s.url) ? [primary.get(s.url)!] : []))),
  ];
  const result = cases.filter(
    (c) =>
      (!party || (c.party?.name ?? "Non renseigné") === party) &&
      matchesBudgetQuery(
        query,
        c.politician.fullName,
        c.title,
        c.party?.name ?? "",
        c.party?.shortName ?? "",
        ...c.sources.map((s) => s.title),
        ...linked(c).flatMap((n) => [n.body, ...n.services])
      )
  );
  return (
    <div className="space-y-4">
      <p>
        Les dossiers ci-dessous concernent directement un responsable politique selon une fiche
        publiée par Poligraph et sourcée auprès de la juridiction financière. Chaque ligne indique
        le stade de la procédure, y compris les issues favorables. La responsabilité d’un service et
        celle d’une personne sont examinées séparément. Le parti est le rattachement historique
        renseigné dans cette fiche.
      </p>
      {source && (
        <p className="rounded-md border p-3">
          {notice?.title ?? "Publication inconnue"} ·{" "}
          <Link className={link} href={href({ vue: "elus" })}>
            Voir tous les dossiers
          </Link>
        </p>
      )}
      <form action={path + "#registre"} className="flex flex-wrap items-end gap-3">
        <input type="hidden" name="vue" value="elus" />
        {source && <input type="hidden" name="source" value={source} />}
        <label className="text-sm font-semibold">
          Élu, organisme ou dossier
          <input name="recherche" type="search" defaultValue={query} className={control} />
        </label>
        {select(
          "Parti renseigné dans le dossier",
          "parti",
          party,
          [...new Set(cases.map((c) => c.party?.name ?? "Non renseigné"))].sort(),
          "Tous les partis"
        )}
        <button className={button}>Rechercher</button>
      </form>
      <p className="text-sm text-muted-foreground">
        {result.length} fiche{result.length > 1 ? "s" : ""} pour cette sélection. Les décisions
        présentées relèvent de la justice financière. La présomption d’innocence s’applique aux
        procédures en cours.
      </p>
      <ul className="divide-y rounded-xl border bg-card px-4">
        {result.map((c) => (
          <li key={c.slug} className="space-y-1 py-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <Link className={"font-semibold " + link} href={"/politiques/" + c.politician.slug}>
                {c.politician.fullName}
              </Link>
              <span className="text-sm">
                {c.party?.slug ? (
                  <Link className={link} href={"/partis/" + c.party.slug}>
                    {c.party.name}
                  </Link>
                ) : (
                  (c.party?.name ?? "Parti non renseigné pour ce dossier")
                )}
              </span>
            </div>
            <Link className={link} href={"/affaires/" + c.slug}>
              {c.title}
            </Link>
            <p className="text-sm">
              {getAffairStatusLabel(c.status, "FINANCIER")}
              {c.verdictDate &&
                " · décision du " + dateLabel(c.verdictDate.toISOString().slice(0, 10))}
              {c.appeal && " · recours signalé"}
            </p>
            {linked(c).map((n) => (
              <p className="text-sm" key={n.url}>
                Publication correspondante ·{" "}
                <Link className={link} href={href({ signal: "Tous", recherche: n.title })}>
                  {n.title}
                </Link>
                {n.findings.length > 0 && " · montant documenté dans la décision"}
              </p>
            ))}
            <div className="flex flex-wrap gap-3 text-sm">
              {c.sources.map((s) => (
                <a key={s.url} className={link} href={s.url}>
                  {s.title}
                </a>
              ))}
            </div>
          </li>
        ))}
      </ul>
      {!result.length && <p>Aucun dossier nominatif publié ne correspond à la sélection.</p>}
    </div>
  );
}
export async function CourtDirectory({ params }: { params: DirectoryParams }) {
  const people = params.vue === "elus";
  const data = await getCourtRegister();
  const tabs = (
    <nav aria-label="Parcourir les contrôles" className="flex flex-wrap gap-2">
      {[
        ["Organismes et services", "organismes"],
        ["Élus et partis", "elus"],
      ].map(([label, vue]) => (
        <Link
          className="inline-flex min-h-11 items-center rounded-full border px-4 font-semibold aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
          aria-current={(vue === "elus") === people ? "page" : undefined}
          key={vue}
          href={href({ vue })}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
  if (people)
    return (
      <section id="registre" className="scroll-mt-24 space-y-4">
        {tabs}
        <h2 className="font-display text-2xl font-bold">
          Responsables politiques visés par une procédure financière
        </h2>
        <Proceedings params={params} notices={data.notices} />
      </section>
    );
  const q = scalar(params.recherche),
    kind = scalar(params.document),
    topic = scalar(params.sujet),
    publisher = scalar(params.juridiction),
    signal = scalar(params.signal),
    org = scalar(params.organisme);
  const result = data.notices.filter(
    (r) =>
      matchesSignal(r, signal) &&
      (!org || org === institutionType(r.title)) &&
      (!kind || r.kind === kind) &&
      (!topic || noticeTopics(r).some((t) => t === topic)) &&
      (!publisher || r.publisher === publisher) &&
      matchesBudgetQuery(
        q,
        r.title,
        r.body,
        r.publisher,
        ...r.services,
        ...r.recommendations,
        ...r.findings.map((f) => f.detail)
      )
  );
  const pages = Math.max(1, Math.ceil(result.length / 15));
  const page = Math.min(pages, Math.max(1, Number.parseInt(scalar(params.page), 10) || 1));
  const selected = result.slice((page - 1) * 15, page * 15);
  const sources = selected.flatMap((r) => [r.url, ...r.documents]);
  const proceedings = sources.length
    ? await getFinancialProceedings(sources).catch(() => null)
    : [];
  const cited = new Set(proceedings?.flatMap((c) => c.sources.map((s) => s.url)));
  const base = {
    recherche: q,
    sujet: topic,
    document: kind,
    juridiction: publisher,
    signal,
    organisme: org,
  };
  return (
    <section id="registre" className="scroll-mt-24 space-y-4">
      {tabs}
      <header>
        <h2 className="font-display text-2xl font-bold">Registre des contrôles financiers</h2>
        <p className="mt-2">
          Recherchez un organisme ou un service dans les publications de la Cour et des chambres
          territoriales et régionales. La sélection initiale présente les montants vérifiés et les
          recommandations explicites relevées dans les sources.{" "}
          <Link className={link} href={href({ signal: "Tous" })}>
            Parcourir les {data.notices.length} publications
          </Link>
        </p>
      </header>
      <form
        action={path + "#registre"}
        className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2 lg:grid-cols-3"
      >
        <label className="text-sm font-semibold sm:col-span-2">
          Organisme, service ou sujet
          <input
            className={control}
            name="recherche"
            type="search"
            defaultValue={q}
            placeholder="Hôpital, école, commune, subvention…"
          />
        </label>
        {select(
          "Afficher",
          "signal",
          signal,
          ["Tous", "Préjudice", "Déficit", "Recommandation"],
          "Constats documentés"
        )}
        {select(
          "Type d’organisme (selon le titre)",
          "organisme",
          org,
          [...new Set(data.notices.map((r) => institutionType(r.title)))].sort(),
          "Tous les organismes"
        )}
        {select(
          "Nature du document",
          "document",
          kind,
          [...new Set(data.notices.map((r) => r.kind))].sort(),
          "Tous les documents"
        )}
        {select(
          "Juridiction émettrice",
          "juridiction",
          publisher,
          [...new Set(data.notices.map((r) => r.publisher))].sort(),
          "Toutes les juridictions"
        )}
        {select(
          "Sujet mentionné",
          "sujet",
          topic,
          [...new Set(data.notices.flatMap(noticeTopics))].sort(),
          "Tous les sujets"
        )}
        <button className={button + " self-end"}>Rechercher</button>
      </form>
      <p className="text-sm text-muted-foreground">
        {result.length} publication{result.length > 1 ? "s" : ""} dans la sélection ·{" "}
        {data.notices.length} au registre · collecte du {dateLabel(data.asOf)}.
      </p>
      {proceedings === null && (
        <p className="text-sm text-muted-foreground">
          Les liens vers les fiches nominatives sont momentanément indisponibles.
        </p>
      )}
      {!selected.length && (
        <p>
          Aucune publication pour cette sélection.{" "}
          <Link className={link} href={href({ signal: "Tous", recherche: q })}>
            Chercher dans toutes les publications
          </Link>
        </p>
      )}
      <ul className="divide-y rounded-xl border bg-card px-4">
        {selected.map((r) => (
          <li key={r.url} className="space-y-2 py-4">
            <p className="text-xs font-semibold text-muted-foreground">
              {r.publisher} · {r.kind} · {dateLabel(r.date)}
            </p>
            <h3 className="font-display text-lg font-bold">
              <a className={link} href={r.url}>
                {r.title}
              </a>
            </h3>
            {r.services.length > 0 && (
              <p className="text-sm">Service cité dans la décision · {r.services.join(", ")}</p>
            )}
            {r.findings.map((f) => (
              <div key={f.evidence + f.detail} className="border-l-2 border-primary pl-3">
                <strong>
                  {f.type} · {euros(f.euros)}
                </strong>
                <p className="text-sm">
                  {f.detail}{" "}
                  <a className={link} href={f.evidence}>
                    Vérifier le montant
                  </a>
                </p>
              </div>
            ))}
            {r.recommendations.map((t) => (
              <blockquote key={t} className="border-l-2 pl-3 text-sm">
                «&nbsp;{t}&nbsp;»{" "}
                <a className={link} href={r.url}>
                  Texte de la juridiction
                </a>
              </blockquote>
            ))}
            {data.pending.includes(r.url) && (
              <p className="text-sm">
                Source en attente de nouvelle vérification. Dernier contrôle réussi le{" "}
                {dateLabel(r.checked)}.
              </p>
            )}
            {[r.url, ...r.documents].some((url) => cited.has(url)) && (
              <p>
                <Link className={link + " text-sm"} href={href({ vue: "elus", source: r.url })}>
                  Voir les responsables politiques directement concernés par cette décision
                </Link>
              </p>
            )}
            {r.response && (
              <a className={link + " text-sm"} href={r.response}>
                Réponse publiée avec le rapport
              </a>
            )}
          </li>
        ))}
      </ul>
      {pages > 1 && (
        <nav aria-label="Pages du registre" className="flex gap-4 text-sm">
          {page > 1 && (
            <Link className={link} href={href({ ...base, page: String(page - 1) })}>
              Précédente
            </Link>
          )}
          Page {page} sur {pages}
          {page < pages && (
            <Link className={link} href={href({ ...base, page: String(page + 1) })}>
              Suivante
            </Link>
          )}
        </nav>
      )}
      <details className="rounded-xl border p-4 text-sm">
        <summary className="cursor-pointer font-semibold">
          Sources, couverture et vérification
        </summary>
        <p className="my-2">
          La collecte quotidienne lit les flux de la Cour et des 21 chambres, le flux des
          publications et les arrêts récents. Elle remonte aussi chaque jour une page du catalogue
          des arrêts et revérifie les publications déjà rencontrées. Cette édition compte{" "}
          {data.unavailableFeeds.length} flux de juridiction indisponible(s) et{" "}
          {data.pending.length} fiche(s) à revérifier.
        </p>
        <p>
          Les sujets sont repérés dans le titre et les constats affichés. Un préjudice chiffré est
          rattaché à un grief et à la page d’une décision relue. Un recours peut modifier ce montant
          ultérieurement. L’empreinte du PDF est vérifiée à chaque collecte de cette pièce. Les
          déficits et recommandations répondent à des formulations explicites du texte officiel. Une
          publication sans montant peut contenir un préjudice encore à documenter. Une amende est
          une sanction distincte. Un rapport sur un service n’attribue aucune faute à ses élus ni à
          leur parti.
        </p>
        <div className="mt-2 flex gap-4">
          <a className={link} href="https://www.ccomptes.fr/fr/flux-rss">
            Flux officiels
          </a>
          <a
            className={link}
            href="https://github.com/ironlam/poligraph/actions/workflows/budget-vigilance.yml"
          >
            Relevés de collecte et de relecture
          </a>
        </div>
      </details>
    </section>
  );
}
