import type { Metadata } from "next";
import { PRESIDENTIAL_COMPARISON_PATH } from "@/lib/presidentielle/comparison-rewrite";
import { PresidentialComparison } from "./comparison-page";

// ISR: the empty form, rendered once (#1572). This page never reads `searchParams`, which would
// render it on every request: a URL that selects candidates or a subject is rewritten by
// src/proxy.ts to the internal `selection` route (see comparison-rewrite.ts).
export const revalidate = 86400;

export const metadata: Metadata = {
  title: "Comparer les programmes, présidentielle 2027",
  description:
    "Comparer côte à côte les mesures publiées des candidats à la présidentielle 2027, sujet par sujet et avec leurs sources.",
  alternates: { canonical: PRESIDENTIAL_COMPARISON_PATH },
  robots: { index: false, follow: true },
};

export default async function PresidentialComparisonPage() {
  return PresidentialComparison({ rawParams: {} });
}
