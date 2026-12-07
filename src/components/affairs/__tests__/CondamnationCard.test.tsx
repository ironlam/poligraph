import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { CondamnationCard } from "../CondamnationCard";

const baseAffair = {
  id: "aff1",
  slug: "test-affair",
  title: "Affaire de test",
  status: "CONDAMNATION_DEFINITIVE" as const,
  category: "CORRUPTION" as const,
  severity: "GRAVE" as const,
  involvement: "DIRECT" as const,
  verdictDate: new Date("2024-06-15"),
  startDate: null,
  factsDate: null,
  sentence: "3 ans avec sursis, 15 000 € d'amende",
  politicianId: "pol1",
  partyAtTimeId: null,
  partyAtTime: null,
  politician: {
    id: "pol1",
    slug: "jean-test",
    firstName: "Jean",
    lastName: "Test",
    fullName: "Jean Test",
    photoUrl: null,
    blobPhotoUrl: null,
    currentParty: null,
  },
  sources: [{ id: "s1" }, { id: "s2" }],
} as unknown as Parameters<typeof CondamnationCard>[0]["affair"];

describe("CondamnationCard", () => {
  it("renders a definitive conviction", () => {
    const { container, getByText } = render(<CondamnationCard affair={baseAffair} definitif />);
    expect(getByText("Affaire de test")).toBeTruthy();
    expect(getByText("Jean Test")).toBeTruthy();
    expect(container.querySelector('[data-definitif="true"]')).toBeTruthy();
  });

  it("renders a non-definitive conviction with prononcee label", () => {
    const nonDef = {
      ...baseAffair,
      status: "CONDAMNATION_PREMIERE_INSTANCE",
    };
    const { getAllByText } = render(<CondamnationCard affair={nonDef} definitif={false} />);
    expect(getAllByText(/non définitif/i, { exact: false }).length).toBeGreaterThan(0);
  });
  it("distingue la date de décision des faits et ne présente pas les faits comme un verdict", () => {
    const { getByText, queryByText } = render(
      <CondamnationCard
        affair={{
          ...baseAffair,
          verdictDate: null,
          startDate: new Date("2025-04-18"),
          factsDate: new Date("2024-10-17"),
        }}
        definitif
      />
    );
    expect(getByText(/Date de décision non renseignée/)).toBeTruthy();
    expect(getByText("17 octobre 2024").closest("time")).toHaveAttribute("dateTime", "2024-10-17");
    expect(queryByText("18 avril 2025")).toBeNull();
  });

  it("nomme le parti de l'époque et le parti actuel quand ils diffèrent", () => {
    const { container } = render(
      <CondamnationCard
        affair={{
          ...baseAffair,
          partyAtTimeId: "p-old",
          partyAtTime: {
            id: "p-old",
            slug: "ancien-parti",
            shortName: "ANC",
            name: "Ancien parti",
            foundedDate: null,
          },
          politician: {
            ...baseAffair.politician,
            currentParty: {
              id: "p-new",
              slug: "nouveau-parti",
              shortName: "NOU",
              name: "Nouveau parti",
              foundedDate: null,
            },
          },
        }}
        definitif
      />
    );
    expect(container.textContent).toContain("(ANC à l'époque, aujourd'hui NOU)");
  });

  it("garde les deux partis quand le parti de l'époque n'a pas de page", () => {
    const { container } = render(
      <CondamnationCard
        affair={{
          ...baseAffair,
          partyAtTimeId: "p-old",
          partyAtTime: {
            id: "p-old",
            slug: null,
            shortName: "ANC",
            name: "Ancien parti",
            foundedDate: null,
          },
          politician: {
            ...baseAffair.politician,
            currentParty: {
              id: "p-new",
              slug: "nouveau-parti",
              shortName: "NOU",
              name: "Nouveau parti",
              foundedDate: null,
            },
          },
        }}
        definitif
      />
    );
    expect(container.textContent).toContain("(ANC à l'époque, aujourd'hui NOU)");
    expect(container.querySelector('a[href^="/affaires/parti/"]')).toBeNull();
  });

  it("n'ajoute pas « aujourd'hui » quand le parti n'a pas changé", () => {
    const party = {
      id: "p-same",
      slug: "meme-parti",
      shortName: "MEM",
      name: "Même parti",
      foundedDate: null,
    };
    const { container } = render(
      <CondamnationCard
        affair={{
          ...baseAffair,
          partyAtTimeId: "p-same",
          partyAtTime: party,
          politician: { ...baseAffair.politician, currentParty: party },
        }}
        definitif
      />
    );
    expect(container.textContent).toContain("(MEM)");
    expect(container.textContent).not.toContain("aujourd'hui");
  });

  it("affiche la décision avec une date lisible et sémantique", () => {
    const { getByText } = render(<CondamnationCard affair={baseAffair} definitif />);
    expect(getByText("15 juin 2024").closest("time")).toHaveAttribute("dateTime", "2024-06-15");
  });
});
