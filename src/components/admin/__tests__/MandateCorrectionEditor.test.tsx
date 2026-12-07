import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
import { MandateCorrectionEditor } from "../MandateCorrectionEditor";
const fetchMock = vi.fn();
const mandate = {
  id: "m1",
  politicianId: "p1",
  type: "DEPUTE_EUROPEEN",
  title: "Député européen",
  institution: "Parlement européen",
  startDate: "2019-01-01T00:00:00Z",
  startDatePrecision: "YEAR" as const,
  endDate: null,
  endDatePrecision: "DAY" as const,
  isCurrent: true,
  officialUrl: null,
  sourceUrl: "https://www.europarl.europa.eu/example",
  source: "WIKIDATA",
  updatedAt: "2026-12-06T12:00:00Z",
};
const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const open = () =>
  fireEvent.click(screen.getByRole("button", { name: "Corriger ou retirer ce mandat" }));
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockResolvedValue({ ok: true });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
describe("MandateCorrectionEditor", () => {
  it("keeps the edit version from opening the form if server props change meanwhile", async () => {
    const view = render(<MandateCorrectionEditor mandate={mandate} />);
    open();
    view.rerender(
      <MandateCorrectionEditor mandate={{ ...mandate, updatedAt: "2026-12-06T12:30:00Z" }} />
    );
    fill("Motif de la correction *", "Correction vérifiée aujourd’hui.");
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer la correction" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body).expectedUpdatedAt).toBe(mandate.updatedAt);
  });
  it("preserves precision and lets a closed mandate have an unknown end", async () => {
    render(<MandateCorrectionEditor mandate={mandate} />);
    open();
    expect((screen.getByLabelText("Début *") as HTMLInputElement).value).toBe("2019");
    fireEvent.click(screen.getByLabelText("Mandat en cours"));
    fill("Motif de la correction *", "Ce mandat est terminé, selon la source officielle.");
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer la correction" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toMatchObject({
      action: "CORRECT",
      startDate: "2019",
      endDate: null,
      isCurrent: false,
      expectedUpdatedAt: mandate.updatedAt,
    });
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });
  it("requires explicit confirmation before removal and sends only the evidence", async () => {
    render(<MandateCorrectionEditor mandate={mandate} />);
    open();
    fill("Action", "REMOVE");
    fill("Motif de la correction *", "Entrée importée à tort.");
    const button = screen.getByRole("button", {
      name: "Retirer le mandat erroné",
    }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    fireEvent.click(screen.getByLabelText(/Je confirme/));
    fireEvent.click(button);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({
      action: "REMOVE",
      politicianId: "p1",
      expectedUpdatedAt: mandate.updatedAt,
      sourceUrl: mandate.sourceUrl,
      reason: "Entrée importée à tort.",
    });
  });
  it("shows server conflicts without hiding the entered correction", async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      json: async () => ({ error: "Ce mandat a changé." }),
    });
    render(<MandateCorrectionEditor mandate={mandate} />);
    open();
    fill("Motif de la correction *", "Correction vérifiée aujourd’hui.");
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer la correction" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Ce mandat a changé.");
    expect(refresh).not.toHaveBeenCalled();
  });
  it("keeps government functions in their dedicated workflow", () => {
    render(<MandateCorrectionEditor mandate={{ ...mandate, type: "MINISTRE" }} />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
