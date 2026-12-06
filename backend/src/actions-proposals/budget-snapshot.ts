import { z } from 'zod';
import { budgetDrepKey } from './budget-identity';
import { formatLovelaceAsAda } from '../governance/drep-stake.util';
import type {
  BudgetCloseCapture,
  BudgetFinalTally,
} from './budget-snapshot.contract';

const text = z.string().min(1);
const decimal = z.string().regex(/^\d+(\.\d{1,6})?$/);
export const closePollSchema = z.strictObject({
  proposalId: text,
  pollId: text,
  responses: z.array(
    z.strictObject({
      id: text,
      drepId: text,
      vote: z.boolean(),
      withdrawn: z.boolean(),
      createdAt: z.iso.datetime({ offset: true }).nullable(),
    }),
  ),
});
const captureSchema = z.strictObject({
  reference: z.strictObject({
    id: text,
    epoch: z.int().nonnegative(),
    capturedAt: z.iso.datetime({ offset: true }),
    source: text,
  }),
  threshold: z
    .strictObject({
      percent: z.number().min(0).max(100),
      comparison: z.enum(['gt', 'gte']),
      basis: text,
    })
    .nullable(),
  powers: z.array(
    z.strictObject({ drepId: text, powerAda: decimal.nullable() }),
  ),
  polls: z.array(closePollSchema),
});
const micro = (value: string) => {
  const [whole, fraction = ''] = value.split('.');
  return BigInt(whole) * 1000000n + BigInt(fraction.padEnd(6, '0'));
};
const share = (value: bigint, total: bigint) => {
  if (total === 0n) return null;
  const units = (value * 1000000n) / total;
  return `${units / 10000n}.${(units % 10000n).toString().padStart(4, '0')}`;
};
const byCodePoint = (a: string, b: string) => {
  if (a === b) return 0;
  return a < b ? -1 : 1;
};
const unique = (values: string[]) => {
  if (new Set(values).size !== values.length)
    throw new Error('Duplicate close-time identity.');
};

/** The one writer of final per-DRep rows. Absent upstream records are never synthesized. */
export function materializeBudgetClose(
  value: BudgetCloseCapture,
): BudgetFinalTally[] {
  const capture = captureSchema.parse(value);
  unique(capture.powers.map((p) => budgetDrepKey(p.drepId)));
  unique(capture.polls.map((p) => p.pollId));
  const powers = new Map(
    capture.powers.map((p) => [budgetDrepKey(p.drepId), p.powerAda]),
  );
  return [...capture.polls]
    .sort((a, b) => byCodePoint(a.pollId, b.pollId))
    .map((poll) => {
      unique(poll.responses.map((r) => r.id));
      unique(poll.responses.map((r) => budgetDrepKey(r.drepId)));
      const sides = [
        { count: 0, power: 0n, unknown: 0 },
        { count: 0, power: 0n, unknown: 0 },
      ];
      const responders = [...poll.responses]
        .sort((a, b) => byCodePoint(a.id, b.id))
        .map((row) => {
          const power = row.withdrawn
            ? null
            : (powers.get(budgetDrepKey(row.drepId)) ?? null);
          if (!row.withdrawn) {
            const side = sides[row.vote ? 0 : 1];
            side.count++;
            if (power === null) side.unknown++;
            else side.power += micro(power);
          }
          return {
            ...row,
            createdAt: row.createdAt ?? null,
            powerAda: power === null ? null : formatLovelaceAsAda(micro(power)),
            sharePercent: null,
          };
        });
      const total = sides[0].power + sides[1].power;
      for (const responder of responders)
        if (responder.powerAda !== null)
          responder.sharePercent = share(micro(responder.powerAda), total);
      const side = (s: (typeof sides)[number]) => ({
        count: s.count,
        powerAda: formatLovelaceAsAda(s.power),
        unknownPowerCount: s.unknown,
        sharePercent: share(s.power, total),
      });
      return {
        proposalId: poll.proposalId,
        pollId: poll.pollId,
        state: 'final',
        snapshot: capture.reference.id,
        snapshotReference: capture.reference,
        threshold: capture.threshold,
        shareBasis: 'known_power',
        totalPowerAda: formatLovelaceAsAda(total),
        responders,
        yes: side(sides[0]),
        no: side(sides[1]),
      };
    });
}
