import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

const mocks = vi.hoisted(() => ({ auth: vi.fn() }));
vi.mock("@/lib/auth", () => ({ isAuthenticated: mocks.auth }));

import { adminAction, adminActionArgs } from "../action";

const schema = z.object({ id: z.string().min(1), count: z.coerce.number().int() }).strict();

beforeEach(() => {
  mocks.auth.mockReset();
  mocks.auth.mockResolvedValue(true);
});

describe("adminAction", () => {
  it("refuse un appel sans session avant toute validation et sans lancer le handler", async () => {
    mocks.auth.mockResolvedValue(false);
    const handler = vi.fn();
    const onInvalid = vi.fn();
    const action = adminAction(schema, handler, { onInvalid });

    await expect(action({ id: "", count: 1 })).rejects.toThrow("Non autorisé");
    expect(handler).not.toHaveBeenCalled();
    expect(onInvalid).not.toHaveBeenCalled();
  });

  it("passe au handler la valeur validée, pas l'argument reçu", async () => {
    const handler = vi.fn(async (input: { id: string; count: number }) => input.count + 1);
    const action = adminAction(schema, handler);

    await expect(action({ id: "a", count: "41" })).resolves.toBe(42);
    expect(handler).toHaveBeenCalledWith({ id: "a", count: 41 });
  });

  it("lève une erreur sur une entrée invalide et ne lance pas le handler", async () => {
    const handler = vi.fn();
    const action = adminAction(schema, handler);

    await expect(action({ id: "", count: 1 })).rejects.toThrow("Requête invalide");
    expect(handler).not.toHaveBeenCalled();
  });

  it("refuse une clé inattendue quand le schéma est strict", async () => {
    const handler = vi.fn();
    const action = adminAction(schema, handler);
    await expect(action({ id: "a", count: 1, isAdmin: true })).rejects.toThrow("Requête invalide");
    expect(handler).not.toHaveBeenCalled();
  });

  it("rend le résultat de onInvalid quand l'écran attend une erreur métier", async () => {
    const handler = vi.fn(async () => ({ ok: true as const }));
    const action = adminAction<typeof schema, { ok: true } | { ok: false; message: string }>(
      schema,
      handler,
      { onInvalid: () => ({ ok: false, message: "Saisie invalide" }) }
    );

    await expect(action({ id: "", count: 1 })).resolves.toEqual({
      ok: false,
      message: "Saisie invalide",
    });
    expect(handler).not.toHaveBeenCalled();
  });

  it("laisse remonter une erreur du handler", async () => {
    const action = adminAction(schema, async () => {
      throw new Error("panne");
    });

    await expect(action({ id: "a", count: 1 })).rejects.toThrow("panne");
  });
});

describe("adminActionArgs", () => {
  const args = z.tuple([z.string().min(1), z.enum(["DONE", "REJECTED"])]);

  it("valide les arguments positionnels et les passe dans l'ordre", async () => {
    const handler = vi.fn(async (id: string, status: "DONE" | "REJECTED") => `${id}:${status}`);
    const action = adminActionArgs(args, handler);

    await expect(action("retour-1", "DONE")).resolves.toBe("retour-1:DONE");
    expect(handler).toHaveBeenCalledWith("retour-1", "DONE");
  });

  it("refuse un argument hors du schéma", async () => {
    const handler = vi.fn();
    const action = adminActionArgs(args, handler);

    await expect(action("retour-1", "PUBLISHED")).rejects.toThrow("Requête invalide");
    expect(handler).not.toHaveBeenCalled();
  });

  it("refuse un argument en trop", async () => {
    const handler = vi.fn();
    const action = adminActionArgs(args, handler);

    await expect(action("retour-1", "DONE", "extra")).rejects.toThrow("Requête invalide");
  });

  it("refuse un appel sans session", async () => {
    mocks.auth.mockResolvedValue(false);
    const handler = vi.fn();

    await expect(adminActionArgs(args, handler)("retour-1", "DONE")).rejects.toThrow(
      "Non autorisé"
    );
    expect(handler).not.toHaveBeenCalled();
  });
});
