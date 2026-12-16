import { z } from 'zod';

const count = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const body = z
  .object({
    eligibility: z.enum(['eligible', 'ineligible', 'unknown']),
    status: z.enum([
      'observed',
      'no_eligible_voters',
      'missing_snapshot',
      'incomplete_snapshot',
      'ineligible',
    ]),
    eligible_voters: count.nullable(),
    voted_voters: count.nullable(),
  })
  .refine(
    (value) =>
      value.status !== 'observed' ||
      (value.eligibility === 'eligible' &&
        value.eligible_voters !== null &&
        value.eligible_voters > 0 &&
        value.voted_voters !== null &&
        value.voted_voters <= value.eligible_voters),
  );

export const actionTurnout = z
  .object({
    id: z.string(),
    proposed_epoch: count,
    closed_epoch: count.nullable(),
    points: z
      .array(
        z.object({
          epoch: count,
          cutoff: z.discriminatedUnion('kind', [
            z.object({
              kind: z.literal('indexed_tip'),
              slot: count,
              block_hash: z.string(),
            }),
            z.object({
              kind: z.enum(['epoch_end', 'action_closed']),
              before_epoch: count,
            }),
          ]),
          drep: body,
          spo: body,
          constitutional_committee: body,
        }),
      )
      .max(16),
  })
  .refine(({ points, proposed_epoch, closed_epoch }) =>
    points.every(
      ({ epoch }, i) =>
        epoch >= proposed_epoch &&
        (closed_epoch === null || epoch <= closed_epoch) &&
        (i === 0 || epoch === points[i - 1].epoch + 1),
    ),
  );
export type ActionTurnout = z.infer<typeof actionTurnout>;
