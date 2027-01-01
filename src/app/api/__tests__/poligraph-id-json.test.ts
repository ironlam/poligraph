import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  mandateFindMany: vi.fn(),
  mandateCount: vi.fn(),
  factCheckFindMany: vi.fn(),
  factCheckCount: vi.fn(),
  scrutinFindMany: vi.fn(),
  scrutinCount: vi.fn(),
  partyFindMany: vi.fn(),
  partyCount: vi.fn(),
  electionFindMany: vi.fn(),
  electionCount: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({
  db: {
    mandate: { findMany: mocks.mandateFindMany, count: mocks.mandateCount },
    factCheck: { findMany: mocks.factCheckFindMany, count: mocks.factCheckCount },
    scrutin: { findMany: mocks.scrutinFindMany, count: mocks.scrutinCount },
    party: { findMany: mocks.partyFindMany, count: mocks.partyCount },
    election: { findMany: mocks.electionFindMany, count: mocks.electionCount },
  },
}));
vi.mock("@/lib/cache", () => ({
  withCache: (response: Response) => response,
}));
vi.mock("@/lib/api/with-public-route", () => ({
  withPublicRoute: <T extends (...args: never[]) => unknown>(handler: T) => handler,
}));

import { GET as getMandats } from "../mandats/route";
import { GET as getFactchecks } from "../factchecks/route";
import { GET as getVotes } from "../votes/route";
import { GET as getPartis } from "../partis/route";
import { GET as getElections } from "../elections/route";

async function firstItem(route: unknown, url: string) {
  const response = await (route as (request: NextRequest) => Promise<Response>)(
    new NextRequest(url)
  );
  expect(response.status).toBe(200);
  const body = await response.json();
  return body.data[0] as Record<string, unknown>;
}

function expectPoligraphId(item: Record<string, unknown>, expected: string | null) {
  expect(Object.keys(item).slice(0, 2)).toEqual(["id", "poligraphId"]);
  expect(item.poligraphId).toBe(expected);
  expect(item).not.toHaveProperty("publicId");
}

const politician = { id: "pol-1", publicId: "PG-000062", slug: "olivier-faure", fullName: "X" };

describe("poligraphId dans les réponses JSON de l'API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    for (const count of [
      mocks.mandateCount,
      mocks.factCheckCount,
      mocks.scrutinCount,
      mocks.partyCount,
      mocks.electionCount,
    ]) {
      count.mockResolvedValue(1);
    }
  });

  it("/api/mandats : mandat et personne", async () => {
    mocks.mandateFindMany.mockResolvedValue([
      {
        id: "man-1",
        publicId: "MA-000542",
        type: "DEPUTE",
        title: "Député",
        startDate: new Date("2024-07-18T00:00:00.000Z"),
        politician: { ...politician, photoUrl: null },
      },
    ]);
    const item = await firstItem(getMandats, "http://localhost/api/mandats");
    expectPoligraphId(item, "MA-000542");
    expectPoligraphId(item.politician as Record<string, unknown>, "PG-000062");
  });

  it("/api/factchecks : fact-check et personnes citées", async () => {
    mocks.factCheckFindMany.mockResolvedValue([
      {
        id: "fc-1",
        publicId: "FC-000542",
        slug: "fc",
        mentions: [{ politician: { ...politician, currentParty: null } }],
      },
    ]);
    const item = await firstItem(getFactchecks, "http://localhost/api/factchecks");
    expectPoligraphId(item, "FC-000542");
    expect(item).not.toHaveProperty("mentions");
    expectPoligraphId((item.politicians as Record<string, unknown>[])[0]!, "PG-000062");
  });

  it("/api/votes : scrutin", async () => {
    mocks.scrutinFindMany.mockResolvedValue([
      { id: "sc-1", publicId: "SC-000542", externalId: "VTANR5L17V1", _count: { votes: 3 } },
    ]);
    const item = await firstItem(getVotes, "http://localhost/api/votes");
    expectPoligraphId(item, "SC-000542");
    expect(item.totalVotes).toBe(3);
  });

  it("/api/partis : parti, null tant qu'aucun identifiant n'est attribué", async () => {
    mocks.partyFindMany.mockResolvedValue([
      { id: "pt-1", publicId: null, slug: "parti", _count: { politicians: 2 } },
    ]);
    const item = await firstItem(getPartis, "http://localhost/api/partis");
    expectPoligraphId(item, null);
    expect(item.memberCount).toBe(2);
  });

  it("/api/elections : élection", async () => {
    mocks.electionFindMany.mockResolvedValue([
      {
        id: "el-1",
        publicId: "EL-000003",
        slug: "presidentielle-2027",
        _count: { candidacies: 53 },
      },
    ]);
    const item = await firstItem(getElections, "http://localhost/api/elections");
    expectPoligraphId(item, "EL-000003");
  });
});
