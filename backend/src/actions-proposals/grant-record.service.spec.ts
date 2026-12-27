import { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import catalogue from '../funding-groups/data/catalogue-v3.json';
import seed from '../funding-groups/data/intersect-grant-rounds-2026-12-20.json';
import { grantRoundSeedSchema } from '../funding-groups/grant-rounds';
import { ProposalRecordService } from './proposal-record.service';

const parsed = grantRoundSeedSchema.parse(seed);
const cycle = parsed.cycles.find((c) => c.slug === 'product-research-2026');
const row = cycle.proposalList.rows.find(
  (r) => r.grant?.grantee === 'NexTrium',
);
const group = catalogue.groups.find((g) => g.slug === 'intersect');

function setup(trackRecord: unknown = null) {
  const db = {
    query: vi.fn((sql: string) =>
      Promise.resolve(
        sql.includes('FROM funding_cycles')
          ? [{ group_slug: 'intersect', slug: cycle.slug }]
          : [],
      ),
    ),
  };
  const groups = {
    findCycle: vi.fn().mockResolvedValue({
      group,
      cycle: { ...cycle, actions: [] },
    }),
  };
  const upstream = {
    memberships: vi.fn().mockResolvedValue([]),
    read: vi.fn(),
  };
  const tracks = { read: vi.fn().mockResolvedValue(trackRecord) };
  const service = new ProposalRecordService(
    db as never,
    groups as never,
    { getProposalById: vi.fn() } as never,
    { read: vi.fn().mockResolvedValue(null) } as never,
    new ConfigService({ CARDANO_NETWORK: 'mainnet' }),
    upstream as never,
    tracks as never,
  );
  return { service, upstream, tracks };
}

describe('grant record', () => {
  it('returns the grant block without upstream, poll or voter data', async () => {
    const { service, upstream } = setup();
    const result = await service.findOne(row.id);
    expect(result?.kind).toBe('grant');
    expect(result?.grant?.grantee).toBe('NexTrium');
    expect(result?.grant?.milestones.length).toBeGreaterThan(0);
    expect(result).not.toHaveProperty('upstreamText');
    expect(result).not.toHaveProperty('upstreamPoll');
    expect(upstream.read).not.toHaveBeenCalled();
  });

  it('attaches the reviewed track record for the record', async () => {
    const summary = { basis: 'committee', grants: 8 };
    const { service, tracks } = setup(summary);
    const result = await service.findOne(row.id);
    expect(tracks.read).toHaveBeenCalledWith([row.id]);
    expect(result?.trackRecord).toEqual(summary);
  });

  it('leads with the source the grant was read from and leaves out the group’s general sources', async () => {
    const { service } = setup();
    const result = await service.findOne(row.id);
    expect(result?.sources.map((source) => source.url)).toEqual([
      row.grant?.source.url,
      ...cycle.sources.map((source) => source.url),
    ]);
  });
});
