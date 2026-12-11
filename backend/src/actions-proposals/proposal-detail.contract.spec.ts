import { describe, expect, it } from 'vitest';
import { proposalDetailInputSchema } from './proposal-detail.contract';
import details from '../funding-groups/data/proposal-details-2026-11-19.json';

describe('funding detail public data boundary (#372)', () => {
  it('rejects duplicate contracts, negative money and non-ADA progress disguised as ADA', () => {
    const base = structuredClone(details[0].detail);
    expect(
      proposalDetailInputSchema.safeParse({
        ...base,
        contracts: [...base.contracts, ...base.contracts],
      }).success,
    ).toBe(false);
    expect(
      proposalDetailInputSchema.safeParse({
        ...base,
        adaParts: { ...base.adaParts, paid: -1 },
      }).success,
    ).toBe(false);
    expect(
      proposalDetailInputSchema.safeParse({
        ...base,
        contracts: [{ ...base.contracts[0], currency: 'USDM' }],
      }).success,
    ).toBe(false);
  });
  it('a measured zero needs the scan sentence; missing cannot silently become zero', () => {
    const base = structuredClone(details[0].detail);
    const measured = { ...base.returned.figure, value: 0 };
    delete (measured as { scanned?: string }).scanned;
    expect(
      proposalDetailInputSchema.safeParse({ ...base, returned: measured })
        .success,
    ).toBe(false);
    expect(
      proposalDetailInputSchema.parse({
        ...base,
        returned: { availability: 'not imported', reason: 'No scan' },
      }).returned,
    ).not.toHaveProperty('value');
  });
});
