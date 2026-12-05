import {
  Briefcase,
  Coins,
  Cpu,
  Globe,
  GraduationCap,
  HeartHandshake,
  HeartPulse,
  Hourglass,
  House,
  Landmark,
  Leaf,
  ScrollText,
  Shield,
  Stamp,
  Theater,
  TrainFront,
  Trophy,
  Users,
  Wheat,
  type LucideIcon,
} from "lucide-react";
import type { ThemeCategory } from "@/types";
import { cn } from "@/lib/utils";

/**
 * One Lucide pictogram per theme, in place of the emoji that the theme labels carried. A theme
 * icon is decorative and never stands alone: the label is always written next to it.
 */
export const THEME_LUCIDE_ICONS: Record<ThemeCategory, LucideIcon> = {
  ECONOMIE_BUDGET: Coins,
  SOCIAL_TRAVAIL: Users,
  EMPLOI_TRAVAIL: Briefcase,
  RETRAITES: Hourglass,
  SOLIDARITES_PROTECTION_SOCIALE: HeartHandshake,
  SOCIETE_DROITS_LIBERTES: ScrollText,
  SECURITE_JUSTICE: Shield,
  ENVIRONNEMENT_ENERGIE: Leaf,
  SANTE: HeartPulse,
  EDUCATION_RECHERCHE: GraduationCap,
  CULTURE: Theater,
  SPORT_JEUNESSE: Trophy,
  EDUCATION_CULTURE: GraduationCap,
  INSTITUTIONS: Landmark,
  AFFAIRES_ETRANGERES_DEFENSE: Globe,
  NUMERIQUE_TECH: Cpu,
  IMMIGRATION: Stamp,
  AGRICULTURE_ALIMENTATION: Wheat,
  LOGEMENT_URBANISME: House,
  TRANSPORTS: TrainFront,
};

export function ThemeIcon({ theme, className }: { theme: ThemeCategory; className?: string }) {
  const Icon = THEME_LUCIDE_ICONS[theme];
  return <Icon aria-hidden="true" className={cn("h-4 w-4 shrink-0", className)} />;
}
