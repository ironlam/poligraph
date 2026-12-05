import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Tinted block for what explains the subject without being part of it: a definition, the dossier
 * a fiche belongs to, a method note. The tint and the icon set it apart from the white cards that
 * carry the data itself.
 */
export function ContextBlock({
  icon: Icon,
  title,
  titleId,
  as: Tag = "h2",
  children,
  className,
}: {
  icon: LucideIcon;
  title: ReactNode;
  titleId: string;
  as?: "h2" | "h3";
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      aria-labelledby={titleId}
      className={cn("rounded-2xl border border-border bg-teinte p-5", className)}
    >
      <div className="flex items-center gap-2.5">
        <Icon aria-hidden="true" className="h-5 w-5 shrink-0 text-primary" />
        <Tag id={titleId} className="min-w-0 font-display text-lg font-bold text-primary">
          {title}
        </Tag>
      </div>
      <div className="mt-3">{children}</div>
    </section>
  );
}
