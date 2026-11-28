import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { RefreshPoliticianProfileButton } from "../RefreshPoliticianProfileButton";

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => vi.unstubAllGlobals());

it("affiche le périmètre, ne charge rien au montage et attend la réponse au clic clavier", async () => {
  let respond!: (value: Response) => void;
  fetchMock.mockReturnValue(
    new Promise<Response>((resolve) => {
      respond = resolve;
    })
  );
  const user = userEvent.setup();
  render(<RefreshPoliticianProfileButton politicianId="pol_1" />);

  const button = screen.getByRole("button", { name: "Rafraîchir cette fiche" });
  expect(button).toHaveAccessibleDescription(/uniquement cette fiche publique/i);
  expect(fetchMock).not.toHaveBeenCalled();
  await user.tab();
  expect(button).toHaveFocus();
  await user.keyboard("{Enter}");
  expect(button).toBeDisabled();
  expect(screen.getByRole("status")).toHaveTextContent("Recalcul de la fiche publique en cours.");
  await user.click(button);
  expect(fetchMock).toHaveBeenCalledExactlyOnceWith("/api/admin/cache/revalidate/profile", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ politicianId: "pol_1" }),
  });

  await act(async () => respond(Response.json({ revalidated: true })));
  expect(button).toBeEnabled();
  expect(screen.getByRole("status")).toHaveTextContent("Fiche publique rafraîchie.");
});

it("annonce un refus du serveur et permet de réessayer", async () => {
  fetchMock.mockResolvedValueOnce(
    Response.json({ error: "Cette fiche n'est plus publique." }, { status: 409 })
  );
  fetchMock.mockResolvedValueOnce(Response.json({ revalidated: true }));
  const user = userEvent.setup();
  render(<RefreshPoliticianProfileButton politicianId="pol_1" />);
  const button = screen.getByRole("button", { name: "Rafraîchir cette fiche" });
  await user.click(button);
  expect(screen.getByRole("status")).toHaveTextContent("Cette fiche n'est plus publique.");
  await user.click(button);
  expect(screen.getByRole("status")).toHaveTextContent("Fiche publique rafraîchie.");
});

it("ne transforme pas une réponse HTML en succès", async () => {
  fetchMock.mockResolvedValue(new Response("<html>Connexion</html>"));
  render(<RefreshPoliticianProfileButton politicianId="pol_1" />);
  await userEvent.click(screen.getByRole("button", { name: "Rafraîchir cette fiche" }));
  expect(screen.getByRole("status")).toHaveTextContent("Le rafraîchissement a échoué.");
});
