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

const zero = {
  readGatewayGovernance: vi.fn((_route: string, query: { vote: string }) =>
    Promise.resolve(envelope(query.vote, 0, 0)),
  ),
} as unknown as BlockfrostService;
const read = (events: object[], extra: object = {}) => ({
  events: events as never,
  throughSlot: 100,
  throughEpoch: 1508,
  slot: 100,
  epoch: 1508,
  truncated: false,
  ...extra,
});

describe('delegation changes in the figures', () => {
  it('counts arrivals and departures over the six figure epochs from the delegation history', async () => {
    const delegations = {
      read: vi.fn(() =>
        Promise.resolve(
          read([
            { direction: 'arrived', epoch: 1508, lovelace: '7000000' },
            { direction: 'arrived', epoch: 1503, lovelace: '2000000' },
            { direction: 'left', epoch: 1505, lovelace: '4000000' },
          ]),
        ),
      ),
    };
    const figures = await loadTimelineFigures(
      zero,
      'preview-a',
      DREP,
      1508,
      delegations,
    );
    expect(delegations.read).toHaveBeenCalledWith(DREP, 1503, 1508);
    expect(figures.summary.delegationChanges).toEqual({
      joined: 2,
      left: 1,
      netLovelace: '5000000',
      fromEpoch: 1503,
      toEpoch: 1508,
    });
    // The DRep OG image (#795) shows this epoch alone.
    expect(figures.summary.epochChanges).toEqual({
      epoch: 1508,
      joined: 1,
      left: 0,
    });
  });

  it('keeps the net unknown when an amount is unknown, and stops at the checkpoint epoch', async () => {
    const figures = await loadTimelineFigures(zero, 'preview-b', DREP, 1508, {
      read: () =>
        Promise.resolve(
          read(
            [
              { direction: 'arrived', epoch: 1506, lovelace: null },
              { direction: 'left', epoch: 1505, lovelace: '1' },
            ],
            { throughEpoch: 1506 },
          ),
        ),
    });
    expect(figures.summary.delegationChanges).toEqual({
      joined: 1,
      left: 1,
      netLovelace: null,
      fromEpoch: 1503,
      toEpoch: 1506,
    });
    // History proven only to 1506 cannot say who joined in 1508.
    expect(figures.summary.epochChanges).toBeNull();
  });

  it.each([
    ['the gateway fails', () => Promise.reject(new Error('503'))],
    ['the walk was cut', () => Promise.resolve(read([], { truncated: true }))],
  ])('is unavailable, never zero, when %s', async (_, answer) => {
    const figures = await loadTimelineFigures(
      zero,
      `preview-${_}`,
      DREP,
      1508,
      { read: answer },
    );
    expect(figures.summary.delegationChanges).toBeNull();
    expect(figures.summary.epochChanges).toBeNull();
    expect(figures.summary.votes?.total).toBe(0);
  });
});
