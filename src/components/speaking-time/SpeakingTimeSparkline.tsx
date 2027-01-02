import { formatMonth, formatSpeakingDuration } from "@/lib/speaking-time/aggregate";

const WIDTH = 300;
const HEIGHT = 48;

/**
 * Monthly columns in inline SVG: no chart library, no client code. The month-by-month table under
 * it carries the same figures for screen readers, so the picture itself is hidden from them.
 */
export function SpeakingTimeSparkline({
  months,
}: {
  months: ReadonlyArray<{ month: string; seconds: number }>;
}) {
  const max = Math.max(...months.map((m) => m.seconds), 1);
  const step = WIDTH / months.length;
  const barWidth = Math.max(2, step * 0.7);
  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      preserveAspectRatio="none"
      className="h-10 w-full text-primary"
      aria-hidden="true"
      focusable="false"
    >
      {months.map((m, i) => {
        const height = Math.max(m.seconds > 0 ? 2 : 0, (m.seconds / max) * HEIGHT);
        return (
          <rect
            key={m.month}
            x={i * step + (step - barWidth) / 2}
            y={HEIGHT - height}
            width={barWidth}
            height={height}
            rx={1.5}
            className="fill-current"
            opacity={i === months.length - 1 ? 1 : 0.55}
          >
            <title>
              {formatMonth(m.month)} : {formatSpeakingDuration(m.seconds)}
            </title>
          </rect>
        );
      })}
    </svg>
  );
}
