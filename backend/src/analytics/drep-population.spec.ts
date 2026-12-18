import { expect, it, vi } from 'vitest';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import type { GatewayDRepDistribution } from './gateway-drep-distribution';
import {
  DRepPopulationController,
  summarizePopulation,
  populationQuery,
} from './drep-population.controller';
import { getPinnedDRepPage } from '../governance/pinned-drep-directory';
vi.mock('../governance/pinned-drep-directory', async (original) => ({
  ...(await original<typeof import('../governance/pinned-drep-directory')>()),
  getPinnedDRepPage: vi.fn(),
}));
const row = (n: number, retired = false) => ({
  amount: String(n),
  active: n % 2 === 0,
  registered: !retired,
  retired,
  delegating_addresses: n,
  voted_actions: n > 0 ? 1 : 0,
  hex: n.toString(16).padStart(56, '0'),
  has_script: false,
  drep_id: `drep${n}`,
});
it('rejects unknown populations and historical requests', () => {
  expect(populationQuery.safeParse({ population: 'all' }).success).toBe(false);
  expect(populationQuery.safeParse({ from: '510' }).success).toBe(false);
});
function setup(split = false) {
  const gateway = {} as BlockfrostService;
  const read = vi.mocked(getPinnedDRepPage).mockReset();
  read.mockImplementation((_, { page }) =>
    Promise.resolve({
      rows: (split
        ? page === 1
          ? Array.from({ length: 100 }, (_, i) => i)
          : [100]
        : [0, 2, 7, 11]
      ).map((n) => row(n, !split && n === 11)) as never,
      snapshot: 'capture-a',
      pagination: {
        page,
        perPage: 100,
        total: split ? 101 : 4,
        totalPages: split ? 2 : 1,
      },
      freshness: {
        epoch: 600,
        chainEpoch: 600,
        updatedAt: '2026-10-10T00:00:00Z',
        gatewayStale: false,
      },
    }),
  );
  const tip = vi.fn<() => Promise<number | null>>().mockResolvedValue(660);
  const indexedRead = vi
    .fn<GatewayDRepDistribution['read']>()
    .mockResolvedValue([]);
  return {
    controller: new DRepPopulationController(
      gateway,
      { tip },
      { read: indexedRead },
    ),
    read,
    tip,
    indexedRead,
  };
}
it('uses one capture for all modes, retaining zero stake and separating voters from activity', async () => {
  const { controller, read } = setup();
  const response = await controller.get({ population: 'compare' });
  expect(response.populations.active).toMatchObject({
    count: 2,
    delegatedLovelace: '2',
    zeroStake: 1,
    everVoted: 1,
    everVotedPercent: 50,
    medianLovelace: '1',
    delegatingAddresses: 2,
  });
  expect(response.populations.registered).toMatchObject({
    count: 3,
    delegatedLovelace: '9',
    meanLovelace: '3',
    medianLovelace: '2',
    delegatingAddresses: 9,
  });
  expect(response.retired).toEqual({ count: 1 });
  expect(response.inactive).toEqual({
    count: 1,
    delegatedLovelace: '7',
    delegatingAddresses: 7,
  });
  expect(Object.keys((await controller.get({})).populations)).toEqual([
    'active',
  ]);
  expect(
    Object.keys(
      (await controller.get({ population: 'registered' })).populations,
    ),
  ).toEqual(['registered']);
  expect(read).toHaveBeenCalledTimes(1);
});
it('returns only the newest available indexed counts without reading the directory', async () => {
  const { controller, read, indexedRead } = setup();
  const point = {
    epoch: 659,
    active: 311,
    registered: 1050,
    registeredLovelace: '1',
    votingPower: {
      delegatedToDReps: '1',
      alwaysAbstain: '0',
      alwaysNoConfidence: '0',
      total: '1',
    },
    concentration: null,
    updatedAt: '2026-10-10T00:00:00Z',
    tipEpoch: 660,
  };
  indexedRead.mockResolvedValueOnce([
    point,
    { ...point, epoch: 660, active: 308, registered: 1049 },
  ]);
  await expect(controller.getIndexed()).resolves.toEqual({
    epoch: 660,
    activeInDistribution: 308,
    registeredAtEpochStart: 1049,
  });
  indexedRead.mockResolvedValueOnce([point]);
  await expect(controller.getIndexed()).resolves.toEqual({
    epoch: 659,
    activeInDistribution: 311,
    registeredAtEpochStart: 1050,
  });
  expect(indexedRead).toHaveBeenCalledWith(659, 660);
  expect(read).not.toHaveBeenCalled();
});
it('does not invent indexed counts when neither epoch is available', async () => {
  const { controller } = setup();
  await expect(controller.getIndexed()).rejects.toMatchObject({ status: 503 });
});
it('uses exact stake and cohort-specific concentration', () => {
  const rows = Array.from({ length: 20 }, () => ({
    ...row(1),
    amount: '9007199254740993',
  }));
  expect(summarizePopulation(rows)).toMatchObject({
    delegatedLovelace: '180143985094819860',
    concentration: { top10: 50, top25: 100 },
  });
  expect(summarizePopulation([])).toMatchObject({
    medianLovelace: null,
    meanLovelace: null,
    everVotedPercent: null,
    concentration: null,
  });
  expect(summarizePopulation([row(0)]).concentration).toBeNull();
});
it('combines multiple pages before computing the median', async () => {
  const { controller, read } = setup(true);
  expect(
    (await controller.get({ population: 'registered' })).populations.registered,
  ).toMatchObject({
    count: 101,
    medianLovelace: '50',
    delegatedLovelace: '5050',
  });
  expect(read.mock.calls[1][1]).toMatchObject({
    page: 2,
    snapshot: 'capture-a',
  });
});
it.each(['duplicate', 'mixed', 'stale', 'snapshot'])(
  'rejects %s pages',
  async (kind) => {
    const { controller, read } = setup(true);
    const original = read.getMockImplementation();
    read.mockImplementation(async (g, q) => {
      const page = await original(g, q);
      if (q.page === 2) {
        if (kind === 'snapshot') page.snapshot = 'capture-b';
        if (kind === 'mixed') page.freshness.updatedAt = '2026-10-10T00:01:00Z';
        if (kind === 'stale') page.freshness.gatewayStale = true;
        if (kind === 'duplicate') page.rows[0].hex = row(0).hex;
      }
      return page;
    });
    await expect(controller.get({})).rejects.toMatchObject({ status: 503 });
  },
);
