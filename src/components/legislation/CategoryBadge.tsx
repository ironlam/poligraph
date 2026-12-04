import { Badge } from "@/components/ui/badge";
import {
  DOSSIER_CATEGORY_COLORS,
  THEME_CATEGORY_COLORS,
  THEME_CATEGORY_LABELS,
} from "@/config/labels";
import { cn } from "@/lib/utils";
import { ThemeIcon } from "@/components/ui/ThemeIcon";
import type { ThemeCategory } from "@/types";

interface CategoryBadgeProps {
  category?: string | null;
  theme?: ThemeCategory | null;
  className?: string;
  showIcon?: boolean;
}

export function CategoryBadge({ category, theme, className, showIcon = true }: CategoryBadgeProps) {
  // Theme takes priority over legacy category
  if (theme) {
    const colorClass = THEME_CATEGORY_COLORS[theme];
    const label = THEME_CATEGORY_LABELS[theme];

    return (
      <Badge variant="outline" className={cn("gap-1", colorClass, className)}>
        {showIcon && <ThemeIcon theme={theme} className="h-3 w-3" />}
        {label}
      </Badge>
    );
  }

  if (!category) return null;

  const colorClass = DOSSIER_CATEGORY_COLORS[category] || "bg-gray-100 text-gray-800";

  return (
    <Badge variant="outline" className={cn(colorClass, className)}>
      {category}
    </Badge>
  );
}
