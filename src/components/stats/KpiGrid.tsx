import type { CSSProperties, ReactNode } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/**
 * Key figures of a statistics page, on one row (three figures) or two rows of two (four figures)
 * at every width. Stacked one per line, they filled a phone screen before the first chart.
 */
export function KpiGrid({
  columns,
  children,
  className,
}: {
  columns: 3 | 4;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "grid gap-2 md:gap-4",
        columns === 3 ? "grid-cols-3" : "grid-cols-2 md:grid-cols-4",
        className
      )}
    >
      {children}
    </div>
  );
}

export function KpiTile({
  value,
  label,
  detail,
  valueClassName,
  valueStyle,
}: {
  value: string;
  label: string;
  detail?: ReactNode;
  valueClassName?: string;
  valueStyle?: CSSProperties;
}) {
  return (
    <Card className="gap-0 py-0">
      <CardContent className="px-2 py-3 text-center md:px-6 md:py-5">
        <div
          className={cn(
            "font-display text-2xl font-extrabold tracking-tight tabular-nums md:text-3xl",
            valueClassName
          )}
          style={valueStyle}
        >
          {value}
        </div>
        <div className="mt-1 text-xs leading-tight text-muted-foreground md:text-sm">{label}</div>
        {detail ? (
          <div className="mt-0.5 text-xs leading-snug text-muted-foreground">{detail}</div>
        ) : null}
      </CardContent>
    </Card>
  );
}
