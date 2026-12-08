import { BudgetNav } from "@/components/budget/BudgetNav";

export default function BudgetLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="container mx-auto max-w-6xl px-4 pb-12 pt-3">
      <BudgetNav />
      <div className="space-y-6 pt-6 sm:pt-9">{children}</div>
    </div>
  );
}
