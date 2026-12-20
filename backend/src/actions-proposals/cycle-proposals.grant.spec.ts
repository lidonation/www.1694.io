import { describe, expect, it, vi } from 'vitest';
import catalogue from '../funding-groups/data/catalogue-v3.json';
import seed from '../funding-groups/data/intersect-grant-rounds-2026-12-20.json';
import { grantRoundSeedSchema } from '../funding-groups/grant-rounds';
import { CycleProposalsService } from './cycle-proposals.service';

const parsed = grantRoundSeedSchema.parse(seed);
const cycle = parsed.cycles.find((c) => c.slug === 'product-research-2026');
const group = catalogue.groups.find((g) => g.slug === 'intersect');

function setup() {
  const groups = {
    findAll: vi.fn().mockResolvedValue([
      {
        ...group,
        cycles: [
          { slug: 'cardano-budget-2026', round: 'vote', hasRecords: true },
          { slug: cycle.slug, round: 'grant', hasRecords: true },
        ],
        defaultCycle: 'cardano-budget-2026',
      },
    ]),
    findCycle: vi.fn().mockResolvedValue({ group, cycle }),
  };
  const upstream = { read: vi.fn() };
  const tracks = {
    linked: vi.fn().mockReturnValue(null),
    rounds: vi.fn().mockResolvedValue([]),
  };
  const service = new CycleProposalsService(
    groups as never,
    { read: vi.fn().mockResolvedValue(null) } as never,
    upstream as never,
    tracks as never,
  );
  return { service, upstream };
}

describe('grant round list', () => {
  it('lists grant rows from the stored round without an upstream read', async () => {
    const { service, upstream } = setup();
    const result = await service.findAll({
      group: 'intersect',
      cycle: cycle.slug,
    });
    expect(upstream.read).not.toHaveBeenCalled();
    expect(result.total).toBe(8);
    expect(result.data.every((r) => r.kind === 'grant' && r.grant)).toBe(true);
  });
});
