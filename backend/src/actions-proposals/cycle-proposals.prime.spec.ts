import { describe, expect, it, vi } from 'vitest';
import catalogue from '../funding-groups/data/catalogue-v3.json';
import seed from '../funding-groups/data/alphagrowth-prime-grants-2026-12-27.json';
import { grantRoundSeedSchema } from '../funding-groups/grant-rounds';
import { CycleProposalsService } from './cycle-proposals.service';

const [cycle] = grantRoundSeedSchema.parse(seed).cycles;
const group = catalogue.groups.find((g) => g.slug === 'alphagrowth');
const menu = {
  ...group,
  cycles: [{ slug: cycle.slug, round: 'grant', hasRecords: true }],
  defaultCycle: cycle.slug,
};
const service = () =>
  new CycleProposalsService(
    {
      findAll: vi.fn().mockResolvedValue([menu]),
      findCycle: vi.fn().mockResolvedValue({ group, cycle }),
    } as never,
    { read: vi.fn().mockResolvedValue(null) } as never,
    { read: vi.fn() } as never,
    {
      linked: vi.fn().mockReturnValue(null),
      rounds: vi.fn().mockResolvedValue([]),
    } as never,
  );

describe('Cardano PRIME grant list', () => {
  it('opens on the grant round when only the group is named', async () => {
    const result = await service().findAll({ group: 'alphagrowth' });
    expect(result.total).toBe(26);
    expect(result.data.every((r) => r.kind === 'grant' && r.grant)).toBe(true);
  });

  it('never reports an amount for a single grant', async () => {
    const { data } = await service().findAll({ group: 'alphagrowth' });
    for (const r of data)
      expect(r.awarded).toMatchObject({ availability: 'not published' });
  });
});
