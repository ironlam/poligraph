import { formatSpeakingDuration } from "@/lib/speaking-time/aggregate";

/**
 * One labelled bar: label and duration on one line, the bar under them. Width is relative to the
 * longest bar of the list, so the eye compares lengths; the duration stays the information.
 */
export function SpeakingTimeBar({
  label,
  seconds,
  max,
  href,
}: {
  label: string;
  seconds: number;
  max: number;
  href?: string;
}) {
  let width = 0;
  if (max > 0) width = Math.max(1, Math.round((seconds / max) * 100));
  if (seconds === 0) width = 0;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        {href ? (
          <a href={href} className="link-inline truncate font-medium">
            {label}
          </a>
        ) : (
          <span className="truncate font-medium">{label}</span>
        )}
        <span className="shrink-0 tabular-nums text-muted-foreground-strong">
          {seconds > 0 ? formatSpeakingDuration(seconds) : "aucun relevé rattaché"}
        </span>
      </div>
      <div className="mt-1 h-2 rounded-full bg-muted" aria-hidden="true">
        <div className="h-2 rounded-full bg-primary" style={{ width: `${width}%` }} />
      </div>
    </div>
  );
}
