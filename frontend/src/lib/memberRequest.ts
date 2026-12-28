import { z } from 'zod';

const source = z.object({
  name: z.string(),
  url: z.string(),
  readAt: z.string(),
});
const kpiValue = z.union([z.number(), z.string()]).nullable();

/** A member's funding request to a DAO, with the member vote on it. */
export const memberRequestSchema = z.object({
  summary: z.string(),
  usd: z.number().positive(),
  payoutPriceUsd: z.number().positive().nullable(),
  votes: z.object({
    yes: z.number().int().nonnegative(),
    no: z.number().int().nonnegative(),
    abstain: z.number().int().nonnegative(),
  }),
  outcome: z.enum(['paid', 'no-funds-left', 'not-passed', 'not-paid']),
  links: z.array(
    z.object({
      kind: z.enum(['vote', 'application', 'video']),
      url: z.string(),
    }),
  ),
  kpis: z.array(
    z.object({
      label: z.string(),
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
