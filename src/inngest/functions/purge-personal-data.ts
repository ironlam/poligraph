import { inngest } from "../client";

/** Weekly clean-up of personal data past its retention period (see /confidentialite). */
export const purgePersonalData = inngest.createFunction(
  {
    id: "purge-personal-data",
    retries: 2,
    concurrency: { limit: 1 },
  },
  { cron: "TZ=Europe/Paris 15 3 * * 0" },
  async ({ step }) => {
    const audit = await step.run("audit-request-meta", async () => {
      const { purgeAuditRequestMeta } = await import("@/services/privacy/purge-audit-request-meta");
      return purgeAuditRequestMeta();
    });
    return { auditRequestMetaCleared: audit.cleared };
  }
);
