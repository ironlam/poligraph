import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FinancialContextReview } from "../FinancialContextReview";
import type { FinancialReviewSubject } from "@/lib/data/factcheck-financial-review";
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
const subject: FinancialReviewSubject = {
  id: "subject",
  fullName: "Personne concernée",
  canValidate: true,
  existing: null,
  declarations: [
    {
      id: "d1",
      type: "INTERETS",
      year: 2025,
      sourceUrl: "https://www.hatvp.fr/pages_nominatives/personne",
      selectable: true,
      version: "doc-version",
    },
  ],
};
afterEach(() => vi.unstubAllGlobals());
describe("financial reference human review form", () => {
  it("does not infer a subject or approve anything when opened", () => {
    render(
      <FinancialContextReview factCheckId="fc" claimText="Revenus cités" subjects={[subject]} />
    );
    expect(screen.getByLabelText("Personne dont les finances sont discutées")).toHaveValue("");
    expect(screen.queryByRole("button", { name: "Valider les références" })).toBeNull();
  });
  it("requires acknowledgement and sends the selected person's documents and covered period", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ reviewedAt: "2026-12-03T10:00:00.000Z" }),
    });
    vi.stubGlobal("fetch", fetchMock);
    render(
      <FinancialContextReview factCheckId="fc" claimText="Revenus cités" subjects={[subject]} />
    );
    fireEvent.change(screen.getByLabelText("Personne dont les finances sont discutées"), {
      target: { value: "subject" },
    });
    const submit = screen.getByRole("button", { name: "Valider les références" });
    expect(submit).toBeDisabled();
    fireEvent.click(screen.getByLabelText(/Déclaration d’intérêts/));
    fireEvent.change(screen.getByLabelText("Sujet personnel concerné"), {
      target: { value: "REVENUS" },
    });
    fireEvent.change(screen.getByLabelText("Première année"), { target: { value: "2020" } });
    fireEvent.change(screen.getByLabelText("Dernière année"), { target: { value: "2024" } });
    fireEvent.change(screen.getByLabelText("Justification de pertinence (interne)"), {
      target: { value: "Revenus et période documentés de la personne concernée." },
    });
    fireEvent.click(screen.getByLabelText(/J’ai lu les documents/));
    expect(submit).toBeEnabled();
    fireEvent.click(submit);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    const body = JSON.parse(fetchMock.mock.calls[0]![1].body);
    expect(body).toMatchObject({
      politicianId: "subject",
      documents: [{ id: "d1", version: "doc-version" }],
      periodStartYear: 2020,
      periodEndYear: 2024,
      confirmed: true,
      expectedClaimText: "Revenus cités",
    });
    await waitFor(() => expect(screen.getByText("Références validées.")).toBeInTheDocument());
  });
  it("offers withdrawal after a mention is no longer confirmed", () => {
    render(
      <FinancialContextReview
        factCheckId="fc"
        claimText="Revenus cités"
        subjects={[
          {
            ...subject,
            canValidate: false,
            existing: {
              declarationIds: ["d1"],
              topic: "REVENUS",
              periodStartYear: 2020,
              periodEndYear: 2024,
              rationale: "Justification de contexte vérifiée",
              reviewedAt: "2026-12-03T10:00:00.000Z",
              stale: false,
            },
          },
        ]}
      />
    );
    fireEvent.change(screen.getByLabelText("Personne dont les finances sont discutées"), {
      target: { value: "subject" },
    });
    expect(screen.getByRole("button", { name: "Valider les références" })).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Retirer les références de cette personne" })
    ).toBeEnabled();
  });
});
