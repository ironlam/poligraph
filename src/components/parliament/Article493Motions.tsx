import { ActionLink } from "@/components/ui/ActionLink";
import { getArticle493Motions } from "@/lib/data/motions-de-censure";
import { formatDate } from "@/lib/utils";
import { AN_VOTES_OPEN_DATA_URL } from "@/lib/votes/motions-de-censure";

export async function Article493Motions() {
  const data = await getArticle493Motions();
  if (!data.firstDate || !data.lastDate) return null;
  return (
    <section aria-labelledby="censure-title" className="border-b border-border py-8">
      <h2 id="censure-title" className="font-display text-2xl font-bold">
        Les motions de censure en chiffres
      </h2>
      <p className="mt-3 leading-relaxed">
        Parmi les scrutins enregistrés par Poligraph du {formatDate(data.firstDate)} au{" "}
        {formatDate(data.lastDate)}, {data.total} motions de censure ont été soumises au vote, dont{" "}
        {data.after493} après un recours au 49.3. {data.adopted}{" "}
        {data.adopted === 1 ? "a été adoptée" : "ont été adoptées"}. Le nombre de motions ne
        correspond pas au nombre de recours au 49.3.
      </p>
      <h3 className="mt-5 font-semibold">Les cinq dernières motions soumises au vote</h3>
      <ul className="mt-2 divide-y divide-border">
        {data.latest.map((motion) => (
          <li key={motion.slug} className="py-3">
            <p className="text-sm text-muted-foreground">
              {formatDate(motion.votingDate)} ·{" "}
              {motion.result === "ADOPTED" ? "Adoptée" : "Rejetée"}
            </p>
            <ActionLink href={`/parlement/votes/${motion.slug}`}>{motion.title}</ActionLink>
          </li>
        ))}
      </ul>
      <a
        href={AN_VOTES_OPEN_DATA_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-11 items-center text-sm underline"
      >
        Source : Assemblée nationale (nouvel onglet)
      </a>
    </section>
  );
}
