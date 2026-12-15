import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const create = vi.fn();
const count = vi.fn();
const executeRaw = vi.fn();
const tx = { visitorFeedback: { create, count }, $executeRaw: executeRaw };
vi.mock("@/lib/db", () => ({
  db: { $transaction: (run: (client: typeof tx) => Promise<unknown>) => run(tx) },
}));

const { POST } = await import("../route");
const { FEEDBACK_GLOBAL_CAP } = await import("@/config/feedback");

function request(body: unknown, headers: Record<string, string> = {}) {
  return new NextRequest("https://poligraph.fr/api/feedback", {
    method: "POST",
    headers: { "content-type": "application/json", host: "poligraph.fr", ...headers },
    body: JSON.stringify(body),
  });
}

const valid = {
  category: "FACTUAL_ERROR",
  message: "Le mandat indiqué est daté de travers.",
  pagePath: "/politiques/yael-braun-pivet?q=secret",
  contactEmail: "marie@example.org",
};

const context = { params: Promise.resolve({}) };

describe("POST /api/feedback", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    create.mockResolvedValue({ id: "cfeedback1" });
    count.mockResolvedValue(0);
  });

  it("enregistre le retour avec un chemin sans paramètres de requête", async () => {
    const response = await POST(request(valid, { origin: "https://poligraph.fr" }), context);

    expect(response.status).toBe(200);
    expect(create).toHaveBeenCalledWith({
      data: {
        category: "FACTUAL_ERROR",
        message: valid.message,
        pagePath: "/politiques/yael-braun-pivet",
        contactEmail: "marie@example.org",
      },
    });
  });

  it("répond comme un succès sans rien enregistrer quand le champ piège est rempli", async () => {
    const response = await POST(request({ ...valid, website: "http://spam.example" }), context);
    expect(response.status).toBe(200);
    expect(create).not.toHaveBeenCalled();
  });

  it("refuse une requête venue d'une autre origine", async () => {
    const response = await POST(request(valid, { origin: "https://evil.example" }), context);
    expect(response.status).toBe(403);
    expect(create).not.toHaveBeenCalled();
  });

  it("refuse un message invalide", async () => {
    const response = await POST(request({ ...valid, message: "court" }), context);
    expect(response.status).toBe(400);
    expect(create).not.toHaveBeenCalled();
  });

  it("refuse l'envoi quand le plafond global de l'heure est atteint", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    count.mockResolvedValue(FEEDBACK_GLOBAL_CAP);

    const response = await POST(request(valid, { origin: "https://poligraph.fr" }), context);

    expect(response.status).toBe(503);
    expect(response.headers.get("Retry-After")).toBe("3600");
    expect(create).not.toHaveBeenCalled();
  });

  it("accepte encore le dernier envoi sous le plafond, compté sur l'heure écoulée", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-15T12:00:00Z") });
    count.mockResolvedValue(FEEDBACK_GLOBAL_CAP - 1);

    const response = await POST(request(valid, { origin: "https://poligraph.fr" }), context);
    vi.useRealTimers();

    expect(response.status).toBe(200);
    expect(count).toHaveBeenCalledWith({
      where: { createdAt: { gte: new Date("2026-12-15T11:00:00Z") } },
    });
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("prend le verrou avant de compter, pour qu'une rafale simultanée ne passe pas en entier", async () => {
    await POST(request(valid, { origin: "https://poligraph.fr" }), context);

    expect(String(executeRaw.mock.calls[0]?.[0])).toContain("pg_advisory_xact_lock");
    const lockOrder = executeRaw.mock.invocationCallOrder[0]!;
    expect(lockOrder).toBeLessThan(count.mock.invocationCallOrder[0]!);
    expect(count.mock.invocationCallOrder[0]!).toBeLessThan(create.mock.invocationCallOrder[0]!);
  });

  it("ne compte pas les envois piégés ou invalides dans le plafond", async () => {
    await POST(request({ ...valid, website: "http://spam.example" }), context);
    await POST(request({ ...valid, message: "court" }), context);
    expect(count).not.toHaveBeenCalled();
    expect(executeRaw).not.toHaveBeenCalled();
  });

  it("répond 503 quand la table n'existe pas encore", async () => {
    count.mockRejectedValue({
      meta: { driverAdapterError: { cause: { kind: "TableDoesNotExist" } } },
    });
    const response = await POST(request(valid), context);
    expect(response.status).toBe(503);
  });

  it("répond 503 quand la table disparaît entre le comptage et l'écriture", async () => {
    create.mockRejectedValue({
      meta: { driverAdapterError: { cause: { kind: "TableDoesNotExist" } } },
    });
    const response = await POST(request(valid), context);
    expect(response.status).toBe(503);
  });
});
