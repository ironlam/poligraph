"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BUDGET_SECTIONS } from "@/config/budget-navigation";

export function BudgetNav() {
  const path = usePathname();
  return (
    <nav aria-label="Budget et dette" className="border-b border-border">
      <ul className="flex flex-wrap gap-x-3 sm:gap-x-6">
        {BUDGET_SECTIONS.map((item) => (
          <li key={item.path}>
            <Link
              href={item.path}
              aria-current={path === item.path ? "page" : undefined}
              className="inline-flex min-h-11 items-center border-b-2 border-transparent text-sm font-bold text-muted-foreground hover:text-foreground aria-[current=page]:border-primary aria-[current=page]:text-primary"
            >
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
