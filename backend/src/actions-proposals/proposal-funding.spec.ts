import { describe, expect, it } from 'vitest';
import { proposalFunding } from './proposal-funding';
import type { ProposalListRow } from './proposal-list.contract';

const ada = (value: number) => ({ availability: 'measured', value });
const none = (availability: string) => ({ availability, reason: 'None.' });
const row = (over: object) =>
  ({
    kind: 'proposal',
    requested: ada(10),
    awarded: ada(8),
    paid: none('not imported'),
    ...over,
  }) as unknown as ProposalListRow;

describe('proposalFunding', () => {
  it('keeps a missing amount apart from zero, and prefers the live payment', () => {
    expect(proposalFunding(row({ awarded: ada(0) }), null)).toEqual({
      requested: { value: 10, currency: 'ADA' },
      awarded: { value: 0, currency: 'ADA' },
      distributed: { availability: 'not imported' },
    });
    expect(
      proposalFunding(row({}), { paid: ada(3) } as never).distributed,
    ).toEqual({ value: 3, currency: 'ADA' });
  });

  it('does not pass off a lump-sum payment as the amount asked for', () => {
    expect(proposalFunding(row({ kind: 'award' }), null).requested).toEqual({
      availability: 'not published',
    });
  });

  it('gives a USDM agreement in USDM', () => {
    const agreement = {
      currency: 'USDM',
      total: null as number | null,
      payments: [{ amount: 1.1 }, { amount: 2.2 }],
    };
    expect(
      proposalFunding(row({ kind: 'award', agreement }), null),
    ).toMatchObject({
      awarded: { availability: 'not published' },
      distributed: { value: 3.3, currency: 'USDM' },
    });
  });
});
