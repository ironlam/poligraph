"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { adminAction } from "@/lib/admin/action";
import type { RequestMeta } from "@/lib/security/audit";
import { prepareFicheImport } from "@/lib/fiche-import/prepare";
import {
  FICHE_IMPORT_LIMITS,
  ficheImportSchema,
  formatImportIssues,
} from "@/lib/fiche-import/schema";
import { analyzeFicheImport } from "@/services/fiche-import/analyze";
import { applyFicheImport } from "@/services/fiche-import/apply";
import type { FicheImportActionResult, FicheImportReport } from "@/types/fiche-import";

const actionSchema = z.object({
  mode: z.enum(["check", "import"]),
  // A little over the parsed limit, so the editor reads the limit message instead of a refusal.
  text: z.string().max(FICHE_IMPORT_LIMITS.textLength + 1),
  acknowledgedHomonymIds: z.array(z.string().min(1).max(64)).max(100),
});

function refused(errors: string[], notices: string[] = []): FicheImportActionResult {
  const report: FicheImportReport = {
    notices,
    errors,
    warnings: [],
    target: null,
    changes: [],
    counts: { mandates: 0, affairs: 0, sources: 0, events: 0 },
  };
  return { kind: "report", report };
}

async function requestMeta(): Promise<RequestMeta> {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for");
  return {
    ip: forwarded?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown",
    userAgent: h.get("user-agent") || "unknown",
  };
}

/**
 * One action, two modes. "check" reads and reports, "import" checks again and writes. The text is
 * parsed on the server both times: what the screen showed is never trusted as the input.
 */
export const ficheImportAction = adminAction(
  actionSchema,
  async ({ mode, text, acknowledgedHomonymIds }): Promise<FicheImportActionResult> => {
    const prepared = prepareFicheImport(text);
    if (!prepared.ok) return refused(prepared.errors);

    const parsed = ficheImportSchema.safeParse(prepared.value);
    if (!parsed.success) return refused(formatImportIssues(parsed.error), prepared.notices);

    if (mode === "check") {
      const { report } = await analyzeFicheImport(parsed.data, prepared.notices);
      return { kind: "report", report };
    }

    const result = await applyFicheImport(
      parsed.data,
      prepared.notices,
      acknowledgedHomonymIds,
      await requestMeta()
    );
    if (result.kind === "refused") return { kind: "report", report: result.report };
    return { kind: "imported", report: result.report, created: result.created };
  },
  { onInvalid: () => refused(["Requête invalide."]) }
);
