import Link from "next/link";
import { ChevronDown } from "lucide-react";
import {
  ARCOM_LICENSE_LABEL,
  SPEAKING_TIME_METHOD_PATH,
  SPEAKING_TIME_PROGRAM_TYPE_LABELS,
} from "@/config/speaking-time";
import {
  formatIsoDay,
  formatMonth,
  formatShortMonth,
  formatSpeakingDuration,
} from "@/lib/speaking-time/aggregate";
import type { ProfileSpeakingTime } from "@/types/speaking-time";
import { SpeakingTimeBar } from "./SpeakingTimeBar";
import { SpeakingTimeSparkline } from "./SpeakingTimeSparkline";

/**
 * Speaking time of one person on television and radio, from the Arcom's monthly files. Rendered
 * only when the Arcom records the person and the name is linked to this profile: nothing at all
 * otherwise, not even an empty block. Server-rendered, no client code.
 */
export function SpeakingTimeBlock({ data }: { data: ProfileSpeakingTime }) {
  const { latest } = data;
  const maxService = latest.services[0]?.seconds ?? 0;
  return (
    <section
      id="temps-de-parole"
      aria-labelledby="temps-de-parole-titre"
      className="mt-8 space-y-4 rounded-lg border bg-card p-4 sm:p-6"
    >
      <h2 id="temps-de-parole-titre" className="font-display text-lg font-bold">
        Temps de parole à la télévision et à la radio
      </h2>

      <p className="flex flex-wrap items-baseline gap-x-2">
        <span className="font-display text-3xl font-extrabold tabular-nums text-primary">
          {formatSpeakingDuration(latest.seconds)}
        </span>
        <span className="text-sm text-muted-foreground-strong">
          en {formatMonth(latest.month)}, dernier mois publié par l{"'"}Arcom
        </span>
      </p>

      {data.months.length > 1 && (
        <figure className="space-y-1">
          <SpeakingTimeSparkline months={data.months} />
          <figcaption className="flex justify-between text-xs text-muted-foreground-strong">
            <span>{formatShortMonth(data.months[0]!.month)}</span>
            <span>{formatShortMonth(latest.month)}</span>
          </figcaption>
        </figure>
      )}

      {latest.services.length > 0 && (
        <div className="space-y-2">
          <h3 className="font-display text-base font-bold">
            Sur quelles antennes en {formatMonth(latest.month)}
          </h3>
          <ul className="space-y-2">
            {latest.services.map((share) => (
              <li key={share.key}>
                <SpeakingTimeBar label={share.key} seconds={share.seconds} max={maxService} />
              </li>
            ))}
          </ul>
          {latest.otherServices.count > 0 && (
            <p className="text-sm text-muted-foreground-strong">
              Et {latest.otherServices.count}{" "}
              {latest.otherServices.count > 1 ? "autres antennes" : "autre antenne"} :{" "}
              {formatSpeakingDuration(latest.otherServices.seconds)}.
            </p>
          )}
          {latest.programTypes.length > 0 && (
            <p className="text-sm text-muted-foreground-strong">
              {latest.programTypes
                .map(
                  (share) =>
                    `${SPEAKING_TIME_PROGRAM_TYPE_LABELS[share.key] ?? share.key} ${formatSpeakingDuration(share.seconds)}`
                )
                .join(", ")}
              .
            </p>
          )}
        </div>
      )}

      <details className="group text-sm">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 font-semibold text-primary [&::-webkit-details-marker]:hidden">
          Chiffres mois par mois
          <ChevronDown
            aria-hidden="true"
            className="h-4 w-4 transition-transform group-open:rotate-180"
          />
        </summary>
        <table className="mt-1 w-full max-w-sm text-left">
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
            {data.months.map((month) => (
              <tr key={month.month} className="border-b border-border/60">
                <td className="py-1">{formatMonth(month.month)}</td>
                <td className="py-1 text-right tabular-nums">
                  {month.seconds > 0 ? formatSpeakingDuration(month.seconds) : "aucun relevé"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>

      <p className="text-xs leading-relaxed text-muted-foreground-strong">
        Minutes déclarées par les chaînes, contrôlées par l{"'"}Arcom : elles ne disent pas si le
        temps est équitable.{" "}
        <Link href={SPEAKING_TIME_METHOD_PATH} prefetch={false} className="link-inline">
          Méthode
        </Link>
        . Source :{" "}
        <a href={data.source.url} target="_blank" rel="noopener noreferrer" className="link-inline">
          Arcom, fichier publié le {formatIsoDay(data.source.publishedAt)} sur data.gouv.fr
          <span className="sr-only"> (ouvre un nouvel onglet)</span>
        </a>{" "}
        ({ARCOM_LICENSE_LABEL}). Nom relevé : {data.label}.
      </p>
    </section>
  );
}
