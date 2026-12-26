import { z } from 'zod';

const count = z.int().nonnegative();

/** Input: which page of a list. */
export const pageInput = z.int().min(1).max(10_000).default(1);

/** Input: words to look for in a list. */
export const queryInput = z
  .string()
  .trim()
  .max(100)
  // The API refuses less, without saying why in a way the agent hears.
  .refine(
    (query) => (query.match(/[\p{L}\p{N}]/gu)?.length ?? 0) >= 2,
    'Expected at least two letters or numbers.',
  );

/** Output fields of a list page; fill them with `pageFields`. */
export const pageShape = {
  total: count.describe('Rows on all pages.'),
  page: count,
  pages: count,
};

/** Response fields `pageFields` needs. */
export const pageSource = {
  totalItems: count,
  currentPage: count,
  totalPages: count,
};

export const pageFields = (raw: z.output<z.ZodObject<typeof pageSource>>) => ({
  total: raw.totalItems,
  page: raw.currentPage,
  pages: raw.totalPages,
});

/** Output fields that say how fresh a result is; fill them with `freshFields`. */
export const freshShape = {
  epoch: count.optional().describe('The current Cardano epoch.'),
  updatedAt: z.string().optional(),
};

/** Response fields `freshFields` needs. */
export const freshSource = {
  chainEpoch: count.nullish(),
  updatedAt: z.string().nullish(),
};

export const freshFields = (
  raw: z.output<z.ZodObject<typeof freshSource>>,
) => ({
  epoch: raw.chainEpoch ?? undefined,
  updatedAt: raw.updatedAt ?? undefined,
});
