import Link from "next/link";

interface ScrutinHeroProps {
  /** « Scrutin public n° 10348 · Assemblée nationale · 3 décembre 2026 » */
  kicker: string;
  title: string;
  /** « Titre explicatif » pill, its subtitle and the official title folded, in policy mode. */
  policy: { subtitle: string | null; officialTitle: string } | null;
  theme: { label: string; href: string } | null;
  /** Plain pills: legislature, reading. */
  pills: string[];
}

/**
 * Navy band of the scrutin page, with the tricolour rule. A fixed navy in both themes: white on
 * #002654 measures 14.9:1. The H1 is the readable title; `<title>` and metadata stay official.
 */
export function ScrutinHero({ kicker, title, policy, theme, pills }: ScrutinHeroProps) {
  return (
    <section aria-labelledby="sc-titre" className="bg-[#002654] text-white">
      <div aria-hidden="true" className="flex h-1">
        <span className="flex-1 bg-[#002654]" />
        <span className="flex-1 bg-white" />
        <span className="flex-1 bg-[#ed2939]" />
      </div>
      <div className="container mx-auto flex flex-col gap-4 px-4 pb-24 pt-6 sm:pt-8">
        <p className="text-sm text-white/85">{kicker}</p>
        <h1
          id="sc-titre"
          className="max-w-4xl font-display text-2xl font-extrabold leading-tight tracking-tight sm:text-[2rem]"
        >
          {title}
        </h1>
        {policy ? (
          <div className="max-w-4xl space-y-2">
            {policy.subtitle ? <p className="text-white/90">{policy.subtitle}</p> : null}
            <details className="text-sm text-white/85">
              <summary className="inline-flex min-h-11 cursor-pointer items-center">
                Titre officiel
              </summary>
              <p className="mt-1 text-white">{policy.officialTitle}</p>
            </details>
          </div>
        ) : null}
        <div className="flex flex-wrap gap-2 text-[0.8125rem]">
          {policy ? (
            <span className="inline-flex min-h-8 items-center rounded-full bg-white px-3 font-semibold text-[#002654]">
              Titre explicatif
            </span>
          ) : null}
          {theme ? (
            // 44 px target around a 32 px pill.
            <Link
              href={theme.href}
              className="group -my-1.5 inline-flex min-h-11 items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <span className="inline-flex min-h-8 items-center rounded-full bg-white/15 px-3 transition-colors group-hover:bg-white/25">
                {theme.label}
              </span>
            </Link>
          ) : null}
          {pills.map((p) => (
            <span
              key={p}
              className="inline-flex min-h-8 items-center rounded-full border border-white/30 px-3"
            >
              {p}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}
