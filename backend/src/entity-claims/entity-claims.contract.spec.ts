import { expect, it } from 'vitest';
import {
  decideEntityClaimSchema,
  submitEntityClaimSchema,
} from './entity-claims.contract';

export const form = {
  code: '1694-claim-ABCD-EFGH',
  name: 'A Person',
  role: 'Director',
  email: 'person@example.org',
  publishedCodeUrl: 'https://example.org/claim',
  authorised: true,
};
it('requires bounded claim evidence and authorisation, stripping caller identity and status', () => {
  expect(
    submitEntityClaimSchema.parse({
      ...form,
      stakeKey: 'forged',
      state: 'approved',
    }),
  ).toEqual({ ...form, note: '' });
  for (const patch of [
    { name: ' ' },
    { role: '' },
    { authorised: false },
    { email: 'bad' },
    { publishedCodeUrl: 'http://example.org' },
    { publishedCodeUrl: 'https://a:b@example.org' },
    { note: 'x'.repeat(5001) },
    { code: 'fake' },
  ])
    expect(
      submitEntityClaimSchema.safeParse({ ...form, ...patch }).success,
    ).toBe(false);
});
it('requires the reviewer’s own non-blank decline reason', () => {
  expect(
    decideEntityClaimSchema.safeParse({ decision: 'decline', reason: ' ' })
      .success,
  ).toBe(false);
  expect(
    decideEntityClaimSchema.parse({ decision: 'approve', stakeKey: 'forged' }),
  ).toEqual({ decision: 'approve' });
});
