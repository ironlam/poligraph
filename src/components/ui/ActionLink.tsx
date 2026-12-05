import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * A link that stands alone on its line and leads to another page of the site: "see the scrutin",
 * "open the dossier". It must read as a link at rest, without hovering, which a phone never does:
 * link colour, underline and an arrow. Colour alone is not enough here, the link token sits close
 * to the text colour. 44 px tall for touch, focus ring kept.
 *
 * Not for links inside a sentence (underline them in place) nor for the main action of a page
 * (use `Button`).
 */
export function ActionLink({
  href,
  children,
  className,
}: {
  href: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Link
      href={href}
      prefetch={false}
      className={cn(
        "group inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-link focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        className
      )}
    >
      <span className="underline decoration-link/40 decoration-2 underline-offset-4 group-hover:decoration-link">
        {children}
      </span>
      <ArrowRight
        className="h-4 w-4 shrink-0 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none"
        aria-hidden="true"
      />
    </Link>
  );
}
