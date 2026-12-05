import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Folds the rest of a list or a long explanation behind one line. Native `<details>`: no script,
 * and what is folded stays in the served HTML, so readers and crawlers keep every link.
 */
export function Fold({
  summary,
  children,
  className,
  summaryClassName,
}: {
  summary: ReactNode;
  children: ReactNode;
  className?: string;
  summaryClassName?: string;
}) {
  return (
    <details className={cn("group", className)}>
      <summary
        className={cn(
          "flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-sm font-bold text-primary [&::-webkit-details-marker]:hidden",
          summaryClassName
        )}
      >
        {summary}
        <ChevronDown
          aria-hidden="true"
          className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180"
        />
      </summary>
      {children}
    </details>
  );
}
