import { describe, expect, it, vi } from 'vitest';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import { loadTimelineFigures } from './timeline-figures';

const DREP = 'drep14wfnrtvjtkfqmj80n082yd97zqjl6r4y3zh55dqaj73zxypxf7z';
const envelope = (vote: string, total: number, count: number) => ({
  slot: 100,
  updated_at: '2026-12-11T09:00:00Z',
  data: {
    total_items: total,
    rows: Array.from({ length: count }, () => ({
      vote,
      vote_epoch: 1508,
      anchor_url: null,
    })),
  },
});

describe('loadTimelineFigures', () => {
  it('rereads a choice whose record grew while it was read instead of failing', async () => {
    let yesReads = 0;
    const chain = {
      readGatewayGovernance: vi.fn(
        (_route: string, query: { vote: string; offset: number }) => {
          if (query.vote !== 'yes')
            return Promise.resolve(envelope(query.vote, 0, 0));
          yesReads++;
          // The first walk sees a total of 2 but only one row; a new vote landed.
          return Promise.resolve(
            yesReads === 1 ? envelope('yes', 2, 1) : envelope('yes', 2, 2),
          );
        },
      ),
    } as unknown as BlockfrostService;
    const figures = await loadTimelineFigures(chain, 'preview', DREP, 1508);
    expect(figures.summary.votes).toMatchObject({ total: 2, yes: 2 });
  });
});
