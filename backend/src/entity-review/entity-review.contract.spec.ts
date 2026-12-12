import { expect, it } from 'vitest';
import { reviewTieSchema } from './entity-review.contract';

it('requires a bounded basis and a valid target, never a caller-selected reviewer or network', () => {
  const tie = {
    kind: 'proposal',
    proposalSource: 'group/test',
    proposalId: 'p',
    basis: 'Public announcement',
  };
  expect(reviewTieSchema.parse(tie)).toEqual(tie);
  for (const input of [
    { ...tie, basis: '  ' },
    { ...tie, basis: 'x'.repeat(20001) },
    { ...tie, proposalSource: ' ' },
    { kind: 'action', actionRef: `${'a'.repeat(64)}#0`, basis: 'No bypass' },
    { kind: 'proposal', proposalId: 'p', basis: 'Reason' },
  ])
    expect(reviewTieSchema.safeParse(input).success).toBe(false);
  expect(
    reviewTieSchema.parse({ ...tie, reviewer: 'someone', network: 'mainnet' }),
  ).toEqual(tie);
  expect(
    reviewTieSchema.parse({
      kind: 'proposal',
      proposalSource: 'group/test/cycle/one',
      proposalId: 'p',
      basis: '  Verified record  ',
    }).basis,
  ).toBe('  Verified record  ');
});
