"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { AFFAIR_POLITICIAN_JUDGMENT_LABELS } from "@/config/labels";
import type { AffairPoliticianJudgment } from "@/generated/prisma";

// ─── Types ───────────────────────────────────────────────────────

type StatsRow = { source: string; judgment: string; count: number };

interface StatsResponse {
  pendingUndecided: number;
  pendingNoMatch: number;
  last7Days: StatsRow[];
}

// ─── Constants ───────────────────────────────────────────────────

const SOURCES = ["JUDILIBRE", "PRESS", "FACTCHECK", "MANUAL"];
const JUDGMENTS = Object.keys(AFFAIR_POLITICIAN_JUDGMENT_LABELS) as AffairPoliticianJudgment[];

const SOURCE_LABELS: Record<string, string> = {
  JUDILIBRE: "Judilibre",
  PRESS: "Presse",
  FACTCHECK: "Fact-check",
  MANUAL: "Manuel",
};

// ─── Page ────────────────────────────────────────────────────────

export default function AffairMatchingDashboardPage() {
  const [data, setData] = useState<StatsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/admin/affair-matching/stats");
        if (!res.ok) throw new Error(`Erreur ${res.status}`);
        setData(await res.json());
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const countFor = (source: string, judgment: string) => {
    if (!data) return 0;
    return data.last7Days.find((r) => r.source === source && r.judgment === judgment)?.count ?? 0;
  };

  return (
    <div className="max-w-5xl mx-auto p-6">
      <h1 className="text-2xl font-semibold mb-1">Tableau de bord - Liaison affaires</h1>
      <p className="text-sm text-muted-foreground mb-6">
        Vue d{"'"}ensemble des décisions de liaison affaire vers politicien.
      </p>

      {loading && <p className="text-muted-foreground">Chargement...</p>}
      {error && (
        <p className="text-destructive" role="alert">
          Erreur : {error}
        </p>
      )}

      {data && (
        <>
          {/* Registry size. Context, not workload: kept small and labelled as such,
              because two big counters here used to read as a backlog to clear. */}
          <section className="mb-8">
            <h2 className="text-lg font-semibold mb-1">Taille du registre</h2>
            <p className="text-sm text-muted-foreground mb-3">
              Ces décisions attendent une relecture, mais seules celles listées plus haut retiennent
              une publication.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Link href="/admin/affair-matching/review?tab=UNDECIDED">
                <Card className="hover:bg-muted/50 transition-colors cursor-pointer">
                  <CardContent className="pt-6">
                    <p className="text-sm text-muted-foreground">Hésitations du résolveur</p>
                    <p className="text-3xl font-bold mt-2 tabular-nums">{data.pendingUndecided}</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      décisions indécises jamais relues
                    </p>
                  </CardContent>
                </Card>
              </Link>
              <Link href="/admin/affair-matching/review?tab=NO_MATCH">
                <Card className="hover:bg-muted/50 transition-colors cursor-pointer">
                  <CardContent className="pt-6">
                    <p className="text-sm text-muted-foreground">Aucun candidat retenu</p>
                    <p className="text-3xl font-bold mt-2 tabular-nums">{data.pendingNoMatch}</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      décisions sans candidat, qui ne bloquent jamais une publication
                    </p>
                  </CardContent>
                </Card>
              </Link>
            </div>
          </section>

          {/* Activity table */}
          <section>
            <h2 className="text-lg font-semibold mb-3">Activité des 7 derniers jours</h2>
            <Card>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b bg-muted/40">
                        <th className="px-4 py-3 text-left font-medium">Source</th>
                        {JUDGMENTS.map((j) => (
                          <th key={j} className="px-4 py-3 text-right font-medium">
                            {AFFAIR_POLITICIAN_JUDGMENT_LABELS[j]}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {SOURCES.map((source, i) => (
                        <tr
                          key={source}
                          className={i < SOURCES.length - 1 ? "border-b" : undefined}
                        >
                          <td className="px-4 py-3 font-medium">
                            {SOURCE_LABELS[source] ?? source}
                          </td>
                          {JUDGMENTS.map((judgment) => {
                            const n = countFor(source, judgment);
                            return (
                              <td
                                key={judgment}
                                className={`px-4 py-3 text-right tabular-nums ${n === 0 ? "text-muted-foreground" : ""}`}
                              >
                                {n}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          </section>

          {/* Link to review */}
          <div className="mt-6">
            <Link
              href="/admin/affair-matching/review"
              className="text-sm text-primary hover:underline"
            >
              Aller à la revue des décisions
            </Link>
          </div>
        </>
      )}
    </div>
  );
}
