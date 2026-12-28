import { z } from 'zod';

const text = z.string().trim().min(1);
const source = z.object({ name: text, url: z.url(), readAt: z.iso.date() });
const kpiValue = z.union([z.number().finite(), text]).nullable();

/** A member's funding request to a DAO, with the member vote on it. */
export const memberRequestSchema = z.object({
  summary: text,
  usd: z.number().positive(),
  /** US dollars per ada the DAO used to pay the round; null when the request had none. */
  payoutPriceUsd: z.number().positive().nullable(),
  votes: z.object({
    yes: z.int().nonnegative(),
    no: z.int().nonnegative(),
    abstain: z.int().nonnegative(),
  }),
  outcome: z.enum(['paid', 'no-funds-left', 'not-passed', 'not-paid']),
  links: z.array(
    z.object({ kind: z.enum(['vote', 'application', 'video']), url: z.url() }),
  ),
  kpis: z.array(
    z.object({
      label: text,
      unit: z.enum(['count', 'usd', 'ada', 'km', 'text']),
      start: kpiValue,
      target: kpiValue,
      latest: kpiValue,
    }),
  ),
  source,
  kpiSource: source.nullable(),
});
export type MemberRequest = z.infer<typeof memberRequestSchema>;
