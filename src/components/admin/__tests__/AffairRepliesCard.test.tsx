import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AffairRepliesCard } from "../AffairRepliesCard";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

const props = {
  affairId: "affair-1",
  publicUrl: "/affaires/affaire-test",
  publicAffair: true,
  replies: [],
};

afterEach(() => {
  vi.unstubAllGlobals();
  refresh.mockClear();
});

it("creates a draft and only offers publication once a draft exists", async () => {
  const request = vi.fn().mockResolvedValue({ ok: true });
  vi.stubGlobal("fetch", request);
  const { rerender } = render(<AffairRepliesCard {...props} />);

  const draftFields = within(screen.getByText("Ajouter un droit de réponse").parentElement!);
  expect(
    screen.queryByRole("button", { name: "Publier le droit de réponse", hidden: true })
  ).toBeNull();
  fireEvent.click(draftFields.getByText("Ajouter un droit de réponse"));
  fireEvent.change(draftFields.getByLabelText("Nom affiché"), { target: { value: "Auteur" } });
  fireEvent.change(draftFields.getByLabelText("Texte autorisé à la publication"), {
    target: { value: "Texte signé.\n\nDeuxième paragraphe." },
  });
  fireEvent.click(draftFields.getByRole("button", { name: "Enregistrer le brouillon" }));
  await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
  expect(request).toHaveBeenCalledWith(
    "/api/admin/affaires/affair-1/droits-de-reponse",
    expect.objectContaining({
      method: "POST",
      body: JSON.stringify({
        author: "Auteur",
        text: "Texte signé.\n\nDeuxième paragraphe.",
        receivedAt: null,
      }),
    })
  );

  rerender(
    <AffairRepliesCard
      {...props}
      replies={[
        {
          id: "reply-1",
          author: "Auteur",
          text: "Texte signé.",
          receivedAt: null,
          publishedAt: null,
          version: 3,
        },
      ]}
    />
  );
  fireEvent.click(screen.getByText("Auteur · Brouillon"));
  fireEvent.click(screen.getByRole("button", { name: "Publier le droit de réponse" }));
  await waitFor(() => expect(refresh).toHaveBeenCalledTimes(2));
  expect(request).toHaveBeenLastCalledWith(
    "/api/admin/affaires/affair-1/droits-de-reponse",
    expect.objectContaining({
      method: "PATCH",
      body: JSON.stringify({
        author: "Auteur",
        text: "Texte signé.",
        receivedAt: null,
        replyId: "reply-1",
        version: 3,
        action: "publish",
      }),
    })
  );
});
