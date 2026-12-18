import { connection } from "next/server";
import { z } from "zod";
import bundled from "@/data/budget/snapshot.json";

const source = z.url({ protocol: /^https$/ });
const siren = z.string().regex(/^\d{9}$/);
const register = z.object({
  year: z.int(),
  source,
  records: z.int().positive(),
  unlinked: z.int().nonnegative(),
  rows: z
    .array(
      z.object({
        siren,
        name: z.string(),
        amount: z.int(),
        entries: z.int().positive(),
        lines: z.array(z.int().positive()).optional(),
        source,
      })
    )
    .min(1),
});
const councils = z.object({
  year: z.int(),
  source,
  rows: z.array(z.object({ siren, name: z.string(), amount: z.int(), source })).min(1),
});
export const editionSchema = z.object({
  asOf: z.iso.date(),
  paymentDelays: z.object({
    year: z.int(),
    source,
    previousSource: source,
    beforeCount: z.int().positive(),
    afterCount: z.int().positive(),
    matched: z.int().positive(),
    rows: z.array(
      z.object({
        siret: z.string().regex(/^\d{14}$/),
        name: z.string(),
        department: z.string(),
        before: z.number().gt(60),
        after: z.number().gt(60),
      })
    ),
  }),
  funding: z.object({
    associations: register,
    companies: z.array(register).min(1),
    press: register,
    intermunicipal: councils,
    departments: councils,
    regions: councils,
    operators: z.object({
      year: z.int(),
      source,
      rows: z
        .array(
          z.object({
            name: z.string(),
            count: z.int().positive(),
            charges: z.int(),
            state: z.int(),
            source,
          })
        )
        .min(1),
    }),
  }),
  years: z
    .array(
      z.object({
        year: z.number().int(),
        source,
        nomenclature: source,
        programmes: z
          .array(
            z.object({
              code: z.string(),
              name: z.string(),
              mission: z.string(),
              ministries: z.array(z.string()),
              initial: z.int(),
              open: z.int(),
              spent: z.int(),
            })
          )
          .min(1),
      })
    )
    .min(1),
  municipalFees: z.object({
    year: z.number().int(),
    rows: z
      .array(
        z.object({
          code: z.string().regex(/^\d{5}$/),
          mission: z.int().nullable(),
          representation: z.int().nullable(),
          source,
        })
      )
      .min(1),
  }),
  expenses: z
    .array(
      z.object({
        code: z.string(),
        title: z.string(),
        source,
        rows: z.array(
          z.object({
            date: z.string(),
            title: z.string(),
            amount: z.number(),
            receipt: source.nullable(),
            official: z.string().nullable(),
            noteAmount: z.number().nullable(),
          })
        ),
      })
    )
    .min(1),
  debt: z.object({
    source,
    quarters: z
      .array(
        z.object({
          period: z.string().regex(/^\d{4}-Q[1-4]$/),
          amount: z.number(),
          share: z.number(),
          state: z.number(),
          agencies: z.number(),
          local: z.number(),
          social: z.number(),
        })
      )
      .min(1),
  }),
});
export type BudgetEdition = z.infer<typeof editionSchema>;

export async function getBudgetEdition(): Promise<BudgetEdition> {
  // Avoid fetching during next build. The checked-in edition also serves offline installations.
  await connection();
  try {
    const response = await fetch(
      "https://raw.githubusercontent.com/ironlam/poligraph/budget-data-v1/src/data/budget/snapshot.json",
      {
        next: { revalidate: 21600 },
        signal: AbortSignal.timeout(4000),
      }
    );
    if (response.ok) {
      const current = editionSchema.safeParse(await response.json());
      if (current.success && current.data.asOf >= bundled.asOf) return current.data;
    }
  } catch {
    // Serve the dated bundled edition if the distribution host cannot be reached.
  }
  return bundled;
}

export function quarterLabel(period: string) {
  const [year, q] = period.split("-Q");
  return `${q === "1" ? "1er" : q + "e"} trimestre ${year}`;
}
