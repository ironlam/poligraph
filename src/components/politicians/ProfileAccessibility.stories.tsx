import type { Meta, StoryObj } from "@storybook/react";
import { ProfileTabs } from "./ProfileTabs";
import { PoliticianSummary } from "./PoliticianSummary";
import { PoliticianSignals } from "./PoliticianSignals";
import type { Signal } from "@/lib/politicians/signals";

const signals: Signal[] = [
  {
    key: "definitives",
    label: "Condamnations définitives",
    value: "1",
    iconKey: "gavel",
    tone: "danger",
    href: "#affaires",
    primary: true,
  },
  {
    key: "prononcees",
    label: "Condamnations non définitives",
    value: "2",
    iconKey: "scale",
    tone: "warning",
    href: "#affaires",
    primary: true,
  },
];

const meta: Meta = {
  title: "Politicians/ProfileAccessibility",
  parameters: { layout: "fullscreen", nextjs: { appDirectory: true } },
};
export default meta;

/** Synthetic data exercises both tones without depending on a live person's judicial data. */
export const Regression: StoryObj = {
  render: () => (
    <main className="mx-auto max-w-5xl space-y-6 p-4" aria-label="Fiche témoin">
      <h1 className="text-2xl font-bold">Accessibilité des fiches</h1>
      <PoliticianSummary
        signals={signals}
        sources={[]}
        relationsHref="#relations"
        lastUpdated="29 novembre 2026"
      />
      <PoliticianSignals signals={signals} />
      <button type="button">Avant les onglets</button>
      <ProfileTabs
        profileContent={<p>Contenu du profil</p>}
        careerContent={<p>Contenu de la carrière</p>}
        votesContent={<p>Contenu des votes</p>}
        patrimoineContent={<p>Contenu du patrimoine</p>}
        factchecksContent={<p>Contenu des fact-checks</p>}
        affairsContent={<p>Contenu des affaires</p>}
        affairsCount={3}
      />
      <button type="button">Après les onglets</button>
    </main>
  ),
};
