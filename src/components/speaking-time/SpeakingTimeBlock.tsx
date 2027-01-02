import Link from "next/link";
import { ChevronDown } from "lucide-react";
import {
  ARCOM_LICENSE_LABEL,
  SPEAKING_TIME_METHOD_PATH,
  SPEAKING_TIME_PROGRAM_TYPE_LABELS,
} from "@/config/speaking-time";
import { formatIsoDay, formatMonth, formatSpeakingDuration } from "@/lib/speaking-time/aggregate";
import type { ProfileSpeakingTime } from "@/types/speaking-time";
import { SpeakingTimeBar } from "./SpeakingTimeBar";
import { SpeakingTimeSparkline } from "./SpeakingTimeSparkline";

/**
 * Speaking time of one person on television and radio, from the Arcom's monthly files. Rendered
 * only when the Arcom records the person and the name is linked to this profile. Compact on
 * purpose (about one third of a phone screen): the total, its month, the monthly average and the
 * curve show at once; antennas, programme types and the month-by-month figures are folded, but in
 * the served HTML. Server-rendered, no client code.
 */
export function SpeakingTimeBlock({ data }: { data: ProfileSpeakingTime }) {
  const { latest, months } = data;
  const maxService = latest.services[0]?.seconds ?? 0;
  const average = Math.round(months.reduce((total, m) => total + m.seconds, 0) / months.length);
  return (
    <section
      id="temps-de-parole"
      aria-labelledby="temps-de-parole-titre"
      className="mt-6 rounded-lg border bg-card p-4"
    >
      <h2 id="temps-de-parole-titre" className="font-display text-base font-bold">
        Temps de parole à la télévision et à la radio
      </h2>

      <div className="mt-2 flex items-end justify-between gap-4 sm:justify-start sm:gap-10">
        <p className="min-w-0">
          <span className="block font-display text-2xl font-extrabold tabular-nums text-primary">
            {formatSpeakingDuration(latest.seconds)}
          </span>
          <span className="block text-sm text-muted-foreground-strong">
            en {formatMonth(latest.month)}
          </span>
        </p>
        {months.length > 1 && (
          <div className="w-32 shrink-0 sm:w-48">
            <SpeakingTimeSparkline months={months} />
          </div>
        )}
      </div>
      {months.length > 1 && (
        <p className="mt-1 text-sm text-muted-foreground-strong">
          Moyenne sur {months.length} mois : {formatSpeakingDuration(average)} par mois.
        </p>
      )}

      <details className="group mt-1 text-sm">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 font-semibold text-primary [&::-webkit-details-marker]:hidden">
          Antennes, émissions et mois
          <ChevronDown
            aria-hidden="true"
            className="h-4 w-4 transition-transform group-open:rotate-180"
          />
        </summary>
        <div className="space-y-3 pb-2">
          {latest.services.length > 0 && (
            <div className="space-y-2">
              <h3 className="font-semibold">Antennes en {formatMonth(latest.month)}</h3>
              <ul className="space-y-2">
                {latest.services.map((share) => (
                  <li key={share.key}>
                    <SpeakingTimeBar label={share.key} seconds={share.seconds} max={maxService} />
                  </li>
                ))}
              </ul>
              {latest.otherServices.count > 0 && (
                <p className="text-muted-foreground-strong">
                  Et {latest.otherServices.count}{" "}
                  {latest.otherServices.count > 1 ? "autres antennes" : "autre antenne"} :{" "}
                  {formatSpeakingDuration(latest.otherServices.seconds)}.
                </p>
              )}
            </div>
          )}
          {latest.programTypes.length > 0 && (
            <p className="text-muted-foreground-strong">
              {latest.programTypes
                .map(
                  (share) =>
                    `${SPEAKING_TIME_PROGRAM_TYPE_LABELS[share.key] ?? share.key} ${formatSpeakingDuration(share.seconds)}`
                )
                .join(", ")}
              .
            </p>
          )}
          <table className="w-full max-w-sm text-left">
            <caption className="sr-only">Temps de parole mois par mois</caption>
            <thead>
              <tr className="border-b text-muted-foreground-strong">
                <th scope="col" className="py-1 font-medium">
                  Mois
                </th>
                <th scope="col" className="py-1 text-right font-medium">
                  Temps de parole
                </th>
              </tr>
            </thead>
            <tbody>
              {months.map((month) => (
                <tr key={month.month} className="border-b border-border/60">
                  <td className="py-1">{formatMonth(month.month)}</td>
                  <td className="py-1 text-right tabular-nums">
                    {month.seconds > 0 ? formatSpeakingDuration(month.seconds) : "aucun relevé"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-xs text-muted-foreground-strong">
            Nom relevé par l{"'"}Arcom : {data.label}.
          </p>
        </div>
      </details>

      <p className="text-xs leading-relaxed text-muted-foreground-strong">
        Déclaré par les chaînes, contrôlé par l{"'"}Arcom, sans jugement d{"'"}équité.{" "}
        <a href={data.source.url} target="_blank" rel="noopener noreferrer" className="link-inline">
          Source du {formatIsoDay(data.source.publishedAt)}
          <span className="sr-only"> : Arcom sur data.gouv.fr, ouvre un nouvel onglet</span>
        </a>{" "}
        ({ARCOM_LICENSE_LABEL}),{" "}
        <Link href={SPEAKING_TIME_METHOD_PATH} prefetch={false} className="link-inline">
          méthode
        </Link>
        .
      </p>
    </section>
  );
}
