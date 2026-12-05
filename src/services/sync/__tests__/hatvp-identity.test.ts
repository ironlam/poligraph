import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ db: {} }));

import { LOCAL_EXECUTIVE_MANDATES, hatvpIdentityKeys } from "@/services/sync/hatvp";

describe("déclarations HATVP des exécutifs locaux", () => {
  it("reconnaît une personne par son identifiant HATVP ou par le chemin de sa page", () => {
    expect(
      hatvpIdentityKeys({
        classement: "lisnardaaadavid5919",
        url_dossier: "/pages_nominatives/lisnard-david",
      })
    ).toEqual(["lisnardaaadavid5919", "pages_nominatives/lisnard-david"]);
    expect(hatvpIdentityKeys({ classement: "", url_dossier: "" })).toEqual([]);
  });

  it("n'accepte un homonyme que s'il détient un mandat du même échelon", () => {
    expect(LOCAL_EXECUTIVE_MANDATES.region).toContain("PRESIDENT_REGION");
    expect(LOCAL_EXECUTIVE_MANDATES.region).not.toContain("CONSEILLER_DEPARTEMENTAL");
    expect(LOCAL_EXECUTIVE_MANDATES.departement).toContain("PRESIDENT_DEPARTEMENT");
    expect(Object.keys(LOCAL_EXECUTIVE_MANDATES)).toEqual(["region", "departement"]);
  });
});
