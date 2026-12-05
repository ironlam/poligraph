import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { BRAND_RED } from "@/config/brand";
import { cn } from "@/lib/utils";

/**
 * Section heading of a public page: navy disc, Outfit title, a rule that starts red. The disc
 * carries a number when the sections form a numbered sequence (fact-check chapters), or a Lucide
 * icon when the section stands on its own. Both are decorative: the title says it all.
 *
 * `size="sm"` is for a heading inside a card or a side column, where the rule would crowd it.
 */
export function ChapterHeading({
  n,
  icon: Icon,
  id,
  title,
  as: Tag = "h2",
  size = "md",
  className,
}: {
  n?: number;
  icon?: LucideIcon;
  id?: string;
  title: ReactNode;
  as?: "h2" | "h3";
  size?: "sm" | "md";
  className?: string;
}) {
  const small = size === "sm";
  return (
    <div className={cn("flex items-center gap-3", !small && "mt-7 mb-1", className)}>
      <span
        aria-hidden="true"
        className={cn(
          "grid shrink-0 place-items-center rounded-full bg-primary font-display font-extrabold text-primary-foreground",
          small ? "h-7 w-7 text-[13px]" : "h-8 w-8 text-[15px]"
        )}
      >
        {Icon ? <Icon className={small ? "h-3.5 w-3.5" : "h-4 w-4"} /> : n}
      </span>
      <Tag
        id={id}
        className={cn(
          "min-w-0 font-display tracking-tight text-primary",
          small ? "text-lg font-bold" : "text-xl font-extrabold sm:text-2xl"
        )}
      >
        {title}
      </Tag>
      {!small && (
        <span aria-hidden="true" className="flex h-0.5 min-w-8 flex-1">
          <span className="w-8 shrink-0" style={{ backgroundColor: BRAND_RED }} />
          <span className="flex-1 bg-border" />
        </span>
      )}
    </div>
  );
}
