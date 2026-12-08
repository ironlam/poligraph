import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}));

import { AffairForm } from "@/components/admin/AffairForm";

const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({ ok: true, json: async () => ({ result: null }) });
  vi.stubGlobal("fetch", fetchMock);
});

const PARTIES = [
  {
    id: "party-rpr",
    name: "Rassemblement pour la République",
    shortName: "RPR",
    foundedDate: "1976-12-05",
    dissolvedDate: "2002-09-21",
    isPublic: false,
  },
  {
    id: "party-re",
    name: "Renaissance",
    shortName: "RE",
    foundedDate: "2016-04-06",
    dissolvedDate: null,
    isPublic: true,
  },
];

const BASE = {
  id: "affair-1",
  politicianId: "pol_1",
  title: "Affaire de test",
  description: "Description de test",
  status: "CONDAMNATION_DEFINITIVE",
  category: "AUTRE",
  involvement: "DIRECT",
  appeal: false,
  factsDate: "1995-03-01",
  partyAtTimeId: null,
  publicationStatus: "DRAFT",
  sources: [
    {
      url: "https://example.test/a",
      title: "Source",
      publisher: "Example",
      publishedAt: "2026-01-01",
      excerpt: "",
      sourceType: "MANUAL",
    },
  ],
};

function field() {
  return screen.getByLabelText("Parti au moment des faits (facultatif)");
}

describe("AffairForm : parti au moment des faits (#1626)", () => {
  it("offre les partis dissous et affiche la valeur enregistrée", () => {
    render(
      <AffairForm
        initialData={{ ...BASE, partyAtTimeId: "party-rpr" } as never}
        parties={PARTIES}
      />
    );
    expect(field()).toHaveValue("party-rpr");
    expect(
      screen.getByRole("option", {
        name: "Rassemblement pour la République (RPR) · dissous en 2002 · sans rubrique publique",
      })
    ).toBeInTheDocument();
    expect(field()).toHaveAccessibleDescription(/Valeur enregistrée : Rassemblement/);
    expect(screen.queryByLabelText("Justification sourcée *")).not.toBeInTheDocument();
  });

  it("signale un parti fondé après la date des faits", () => {
    render(<AffairForm initialData={{ ...BASE } as never} parties={PARTIES} />);
    expect(screen.getByRole("status")).toHaveTextContent("");
    fireEvent.change(field(), { target: { value: "party-re" } });
    expect(screen.getByRole("status")).toHaveTextContent(
      "La date des faits (01/03/1995) précède la fondation de ce parti (06/04/2016)."
    );
    fireEvent.change(field(), { target: { value: "party-rpr" } });
    expect(screen.getByRole("status")).toHaveTextContent("");
  });

  it("signale des faits postérieurs à la dissolution", () => {
    render(
      <AffairForm initialData={{ ...BASE, factsDate: "2010-01-01" } as never} parties={PARTIES} />
    );
    fireEvent.change(field(), { target: { value: "party-rpr" } });
    expect(screen.getByRole("status")).toHaveTextContent(/postérieure à la dissolution/);
  });

  it("exige une justification avant d'envoyer un changement, retrait compris", async () => {
    render(
      <AffairForm
        initialData={{ ...BASE, partyAtTimeId: "party-rpr" } as never}
        parties={PARTIES}
      />
    );
    fireEvent.change(field(), { target: { value: "" } });
    const justification = screen.getByLabelText("Justification sourcée *");
    // `required` would let the browser block the submit; jsdom does not, so the form check runs.
    justification.removeAttribute("required");
    fireEvent.submit(field().closest("form")!);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Justifiez le changement de parti au moment des faits par une source"
    );
    expect(fetchMock).not.toHaveBeenCalledWith("/api/admin/affaires/affair-1", expect.anything());

    fireEvent.change(justification, { target: { value: "JO du 4 mars 1995." } });
    fireEvent.submit(field().closest("form")!);
    await vi.waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith("/api/admin/affaires/affair-1", expect.anything())
    );
    const call = fetchMock.mock.calls.find((c) => c[0] === "/api/admin/affaires/affair-1")!;
    expect(JSON.parse(call[1].body)).toMatchObject({
      partyAtTimeId: null,
      partyAtTimeJustification: "JO du 4 mars 1995.",
      partyAtTimeExpectedId: "party-rpr",
    });
  });

  it("n'envoie pas la valeur chargée quand elle n'a pas changé", async () => {
    render(
      <AffairForm
        initialData={{ ...BASE, partyAtTimeId: "party-rpr" } as never}
        parties={PARTIES}
      />
    );
    fireEvent.submit(field().closest("form")!);
    await vi.waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith("/api/admin/affaires/affair-1", expect.anything())
    );
    const call = fetchMock.mock.calls.find((c) => c[0] === "/api/admin/affaires/affair-1")!;
    expect(JSON.parse(call[1].body)).not.toHaveProperty("partyAtTimeId");
  });

  it("reprend la valeur enregistrée après une publication refusée mais des champs enregistrés", async () => {
    render(
      <AffairForm
        initialData={{ ...BASE, partyAtTimeId: "party-rpr" } as never}
        parties={PARTIES}
      />
    );
    fetchMock.mockImplementation(async (url: string) =>
      url === "/api/admin/affaires/affair-1"
        ? {
            ok: false,
            json: async () => ({
              error: "Affaire non publiable",
              reasons: ["Source manquante"],
              fieldsSaved: true,
            }),
          }
        : { ok: true, json: async () => ({ result: null }) }
    );
    fireEvent.change(field(), { target: { value: "party-re" } });
    fireEvent.change(screen.getByLabelText("Justification sourcée *"), {
      target: { value: "JO du 4 mars 1995." },
    });
    fireEvent.submit(field().closest("form")!);
    await screen.findByRole("alert");
    // The party is now stored: no justification asked again, and a retry sends no party change.
    expect(screen.queryByLabelText("Justification sourcée *")).not.toBeInTheDocument();
    fetchMock.mockClear();
    fireEvent.submit(field().closest("form")!);
    await vi.waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith("/api/admin/affaires/affair-1", expect.anything())
    );
    const call = fetchMock.mock.calls.find((c) => c[0] === "/api/admin/affaires/affair-1")!;
    expect(JSON.parse(call[1].body)).not.toHaveProperty("partyAtTimeExpectedId");
    expect(JSON.parse(call[1].body)).not.toHaveProperty("partyAtTimeId");
  });

  it("n'apparaît pas à la création", () => {
    render(<AffairForm parties={PARTIES} />);
    expect(
      screen.queryByLabelText("Parti au moment des faits (facultatif)")
    ).not.toBeInTheDocument();
  });
});
