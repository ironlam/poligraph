import type { ReactNode } from "react";
import { Fold } from "@/components/ui/Fold";

interface MethodologyDisclaimerProps {
  children: ReactNode;
  /** Optional detail, folded but present in the served HTML. */
  details?: ReactNode;
}

export function MethodologyDisclaimer({ children, details }: MethodologyDisclaimerProps) {
  return (
    <div className="rounded-lg border border-blue-200 bg-blue-50 dark:border-blue-800 dark:bg-blue-950/30 p-4">
      <p className="text-sm text-blue-800 dark:text-blue-300 leading-relaxed">{children}</p>
      {details && (
        <Fold summary="En savoir plus" className="mt-1" summaryClassName="text-xs font-bold">
          <div className="mt-1 pt-3 border-t border-blue-200 dark:border-blue-800 text-xs text-blue-700 dark:text-blue-400 leading-relaxed space-y-1">
            {details}
          </div>
        </Fold>
      )}
    </div>
  );
}
