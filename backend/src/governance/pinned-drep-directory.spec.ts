import { runtimeFixture } from '../runtime-config/runtime-config.fixture';
import { Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { bech32 } from 'bech32';
import type { DataSource } from 'typeorm';
import { describe, expect, it, vi } from 'vitest';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import { GatewayGovernanceUnavailable } from '../blockfrost/gateway-governance';
import type { Metrics } from '../common/types';
import { MiscellaneousController } from '../miscellaneous/miscellaneous.controller';
import { MiscellaneousService } from '../miscellaneous/miscellaneous.service';
import { GovernanceService } from './governance.service';
import { getPinnedDRepPage } from './pinned-drep-directory';

const raw = 'a'.repeat(56);
const keyHex = `22${raw}`;
const scriptHex = `23${raw}`;
const credential = (hex: string, prefix = 'drep') =>
  bech32.encode(prefix, bech32.toWords(Buffer.from(hex, 'hex')));
const keyId = credential(keyHex);
const scriptId = credential(scriptHex);
const legacyKey = credential(raw);
const time = '2026-12-01T12:00:00Z';
const localTime = '2026-12-01T11:00:00Z';
const envelope = {
  source: 'dbsync',
  network: 'preview',
  snapshot: 'capture-token',
  block_hash: 'b'.repeat(64),
  block_height: 88,
  slot: 100,
  epoch: 1200,
  voting_power_epoch: 1199,
  updated_at: time,
  freshness: 'current',
};
const row = {
  drep_id: keyId,
  hex: keyHex,
  has_script: false,
  registered: true,
  active: true,
  retired: false,
  amount: '4000000',
  voted_actions: 5,
  delegating_addresses: 9,
  metadata: null,
};
const script = {
  ...row,
  drep_id: scriptId,
  hex: scriptHex,
  has_script: true,
  active: false,
  voted_actions: 2,
  delegating_addresses: 3,
};
const figures = {
  ...envelope,
  data: {
    registered_dreps: 2,
    active_dreps: 1,
    delegating_addresses: 12,
    voting_power: {
      delegated_to_dreps: '8000000',
      always_abstain: '1000000',
      always_no_confidence: '2000000',
      total: '11000000',
    },
    voting_power_concentration: {
      top10: 100,
      top25: 100,
      top50: 100,
      top100: 100,
    },
    drep_turnout: {
      percentage: null,
      action_count: 1,
      window_epochs: 6,
      denominator: 'epoch_snapshot',
      historical_action_count: 1,
      vote_count: 2,
      missing_power_vote_count: 1,
      stored_power_vote_count: 0,
    },
  },
};
const local = {
  drepId: legacyKey,
  hex: raw,
  hasScript: false,
  isClaimed: true,
  voltaireDrepId: 42,
  delegationVoteCount: 0,
  governanceVoteCount: 0,
  votingPowerAda: '1',
  createdAt: new Date(localTime),
  updatedAt: new Date(localTime),
};

function setup(
  opts: {
    enabled?: boolean;
    figuresUnavailable?: boolean;
    figuresFreshness?: string;
    wrongNetwork?: boolean;
    badPage?: boolean;
    gate?: Promise<void>;
  } = {},
) {
  const query = vi.fn((sql: string): Promise<unknown> => {
    if (sql.includes('FROM signature s'))
      return Promise.resolve([
        { drep_bech32: local.drepId, id: local.voltaireDrepId },
      ]);
    return Promise.resolve([]);
  });
  const find = vi.fn().mockResolvedValue([local]);
  const db = {
    query,
    getRepository: () => ({
      find,
    }),
  } as unknown as DataSource;
  const read = vi.fn<
    (
      route: string,
      params: Record<string, string | number>,
      signal: AbortSignal,
    ) => Promise<unknown>
  >(async (route, params) => {
    await opts.gate;
    if (route.endsWith('/figures')) {
      if (opts.figuresUnavailable) throw new Error('unavailable');
      if (opts.wrongNetwork) return { ...figures, network: 'mainnet' };
      if ('figuresFreshness' in opts)
        return { ...figures, freshness: opts.figuresFreshness };
      return figures;
    }
    if (!params.page) throw new Error('Directory read without a page');
    const page = Number(params.page);
    const limit = Number(params.limit);
    // The gateway reads the page as an unsigned 32-bit number.
    if (page > 0xffff_ffff) throw new Error('Request failed with status 400');
    const selected = params.credential === 'script' ? script : row;
    const pageRow =
      params.sort === 'live_stake'
        ? {
            ...selected,
            live_stake: { lovelace: '1250000', as_of: time, epoch: 1200 },
          }
        : selected;
    return {
      ...envelope,
      network: opts.wrongNetwork ? 'mainnet' : 'preview',
      data: page <= 6 ? [pageRow] : [],
      pagination: {
        page: opts.badPage ? page + 1 : page,
        limit,
        total: 6,
        total_pages: Math.ceil(6 / limit),
      },
    };
  });
  const chain = {
    gatewayDrepDirectorySnapshotNetwork:
      opts.enabled === false ? null : 'preview',
    readGatewayGovernance: read,
    getLatestBlock: vi.fn().mockResolvedValue({ epoch: 1201 }),
  } as unknown as BlockfrostService;
  const service = new GovernanceService(
    runtimeFixture(new ConfigService()),
    db,
    new ConfigService(),
    chain,
  );
  const misc = new MiscellaneousService(
    db,
    chain,
    undefined,
    undefined,
    undefined,
    undefined,
  );
  const indexedMetrics = {
    totalActiveDReps: 10,
    totalLiveStake: 13,
    totalRegisteredStakeAddresses: 30,
    totalProposals: 51,
    liveProposals: 3,
    treasury: { balance: 150, withdrawn: 12, epoch: 1198 },
  } as Metrics;
  const existingMetrics = vi
    .spyOn(misc, 'getMetrics')
    .mockResolvedValue(indexedMetrics);
  return {
    service,
    controller: new MiscellaneousController(misc),
    indexedMetrics,
    existingMetrics,
    read,
    query,
    find,
  };
}

describe('pinned gateway directory', () => {
  it('reads one arbitrary numbered page and joins only the app claims of its credential aliases', async () => {
    const { service, read, query } = setup();
    const list = await service.getAllDReps(
      '',
      4,
      1,
      'voting_power',
      'desc',
      'active',
    );
    expect(list).toMatchObject({
      epoch: 1199,
      chainEpoch: 1200,
      updatedAt: new Date(time).toISOString(),
      pagination: { page: 4, perPage: 1, total: 6, totalPages: 6 },
      data: [
        {
          view: keyId,
          live_stake: null,
          voting_power: 4,
          isClaimed: true,
          governance_vote_count: 5,
        },
      ],
    });
    expect(read.mock.calls.map(([route, params]) => [route, params])).toEqual([
      [
        'drep-directory',
        { page: 4, limit: 1, registration: 'registered', status: 'active' },
      ],
    ]);
    expect(query.mock.calls).toContainEqual([
      expect.stringContaining('FROM signature s'),
      [expect.arrayContaining([keyId, legacyKey])],
    ]);
    expect(
      query.mock.calls.some(([sql]) =>
        /proposal_votes|drep_delegators|sync_state|\bdreps\b/.test(sql),
      ),
    ).toBe(false);
  });

  it('pushes the script filter down without merging it with a same-hash key, and preserves an empty page', async () => {
    const { service, read } = setup();
    const result = await service.getAllDReps(
      '',
      1,
      1,
      undefined,
      'DESC',
      'inactive',
      undefined,
      false,
      'has_script',
    );
    expect(result.data).toMatchObject([
      { view: scriptId, live_stake: null, isClaimed: false },
    ]);
    expect(read.mock.calls[0]?.[1]).toEqual({
      page: 1,
      limit: 1,
      registration: 'registered',
      status: 'inactive',
      credential: 'script',
    });
    const beyond = await service.getAllDReps('', 7, 1);
    expect(beyond).toMatchObject({
      data: [],
      pagination: { page: 7, total: 6, totalPages: 6 },
    });
    expect(read).toHaveBeenCalledTimes(2);
  });

  it.each([{ badPage: true }, { wrongNetwork: true }])(
    'answers 503 for invalid numbered data and never serves the index: %j',
    async (options) => {
      const { service, read, find } = setup(options);
      await expect(service.getAllDReps('', 1, 1)).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
      expect(read).toHaveBeenCalledTimes(1);
      expect(find).not.toHaveBeenCalled();
    },
  );

  it.each([
    [
      'retired by default',
      { ...row, active: false, registered: false, retired: true },
      false,
    ],
    ['never registered', { ...row, active: false, registered: false }, true],
    [
      'an automatic voting option',
      {
        ...row,
        drep_id: 'drep_always_abstain',
        hex: '',
        active: false,
        registered: false,
      },
      true,
    ],
  ] as const)(
    'rejects a gateway page containing %s',
    async (_label, invalid, includeRetired) => {
      const { service, read, query } = setup();
      read.mockResolvedValueOnce({
        ...envelope,
        data: [invalid],
        pagination: { page: 1, limit: 1, total: 1, total_pages: 1 },
      });
      await expect(
        service.getAllDReps(
          '',
          1,
          1,
          undefined,
          undefined,
          undefined,
          undefined,
          includeRetired,
        ),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
      expect(query).not.toHaveBeenCalled();
    },
  );

  it('holds a failed numbered page briefly and keeps the reason out of the 503', async () => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    const { service, read } = setup({ badPage: true });
    const unavailable = { message: 'The DRep directory is unavailable.' };
    await expect(service.getAllDReps('', 1, 1)).rejects.toMatchObject(
      unavailable,
    );
    await expect(service.getAllDReps('', 2, 1)).rejects.toMatchObject(
      unavailable,
    );
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('keeps the figures failure reason out of the 503', async () => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    const { controller } = setup({ figuresUnavailable: true });
    await expect(controller.getMetrics('directory')).rejects.toMatchObject({
      message: 'DRep figures are unavailable.',
    });
  });

  it.each([{ figuresUnavailable: true }, { wrongNetwork: true }])(
    'answers 503 for the directory figures without fetching rows: %j',
    async (options) => {
      const { controller, read } = setup(options);
      await expect(controller.getMetrics('directory')).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
      expect(read.mock.calls.map(([route, params]) => [route, params])).toEqual(
        [['drep-directory/figures', {}]],
      );
    },
  );

  it('reads a numbered contract capture with nullable tip height and credential fields', async () => {
    const { service, read } = setup();
    read.mockResolvedValueOnce({
      ...envelope,
      block_hash: undefined,
      block_height: null,
      voting_power_epoch: null,
      data: [{ ...script, hex: null, has_script: null }],
      pagination: { page: 1, limit: 1, total: 1, total_pages: 1 },
    });
    const list = await service.getAllDReps('', 1, 1);
    expect(list.data.map((item) => item.view)).toEqual([scriptId]);
  });

  it('sorts a numbered browse page by the same observed stake it displays', async () => {
    const { service, read } = setup();
    const page = await service.getAllDReps('', 1, 1, 'live_stake', 'asc');
    expect(page.data).toMatchObject([
      { view: keyId, live_stake: 1.25, live_stake_as_of: time },
    ]);
    expect(read).toHaveBeenCalledWith(
      'drep-directory',
      {
        page: 1,
        limit: 1,
        registration: 'registered',
        sort: 'live_stake',
        order: 'asc',
      },
      expect.any(AbortSignal),
    );
  });

  it('serves a first directory page with one page read and one figures read', async () => {
    const { service, controller, existingMetrics, read, query } = setup();
    read.mockResolvedValueOnce({
      ...envelope,
      data: [row],
      pagination: { page: 1, limit: 1, total: 2, total_pages: 2 },
    });
    const [list, metrics] = await Promise.all([
      service.getAllDReps('', 1, 1),
      controller.getMetrics('directory'),
    ]);
    expect(list).toMatchObject({
      epoch: 1199,
      chainEpoch: 1200,
      pagination: {
        page: 1,
        perPage: 1,
        total: metrics.totalRegisteredDReps,
        totalPages: 2,
      },
      data: [{ view: keyId, voting_power: 4, live_stake: null }],
    });
    expect(metrics).toMatchObject({
      epoch: 1199,
      chainEpoch: 1200,
      updatedAt: new Date(time).toISOString(),
      totalRegisteredDReps: 2,
      totalActiveDReps: 1,
      totalRegisteredStakeAddresses: 12,
      totalLiveStake: null,
      votingPower: {
        delegatedToDReps: 8,
        alwaysAbstain: 1,
        alwaysNoConfidence: 2,
        total: 11,
      },
      votingPowerConcentration: { top100: 100 },
      drepTurnout: { percentage: null, missingPowerVoteCount: 1 },
    });
    expect(existingMetrics).not.toHaveBeenCalled();
    expect(read.mock.calls.map(([route, params]) => [route, params])).toEqual([
      ['drep-directory', { page: 1, limit: 1, registration: 'registered' }],
      ['drep-directory/figures', {}],
    ]);
    expect(
      query.mock.calls.some(([sql]) => sql.includes('FROM proposal_votes')),
    ).toBe(false);
  });

  it('reads the last page the gateway accepts for a page beyond its limit', async () => {
    const { service, read } = setup();
    const beyond = await service.getAllDReps('', 2 ** 32, 1);
    expect(beyond).toMatchObject({
      data: [],
      pagination: { page: 2 ** 32, total: 6, totalPages: 6 },
    });
    expect(read.mock.calls.map(([route, params]) => [route, params])).toEqual([
      [
        'drep-directory',
        { page: 0xffff_ffff, limit: 1, registration: 'registered' },
      ],
    ]);
  });

  it('serves the last standalone figures while expired ones refresh', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const options: { gate?: Promise<void> } = {};
      const { controller, read } = setup(options);
      expect(await controller.getMetrics('directory')).toMatchObject({
        totalActiveDReps: 1,
      });
      let release = () => {};
      options.gate = new Promise((resolve) => (release = resolve));
      vi.setSystemTime(Date.now() + 5 * 60_000 + 1);
      expect(await controller.getMetrics('directory')).toMatchObject({
        totalActiveDReps: 1,
      });
      expect(read).toHaveBeenCalledTimes(2);
      release();
    } finally {
      vi.useRealTimers();
    }
  });

  it('logs why a numbered page was discarded', async () => {
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});
    try {
      const { service } = setup({ badPage: true });
      await expect(service.getAllDReps('', 1, 1)).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('(Inconsistent gateway directory page)'),
      );
    } finally {
      warn.mockRestore();
    }
  });

  it.each([
    ['stale', true],
    ['current', false],
  ])(
    'reports a %s gateway capture as gatewayStale %s',
    async (freshness, gatewayStale) => {
      const { controller } = setup({ figuresFreshness: freshness });
      expect(await controller.getMetrics('directory')).toMatchObject({
        totalActiveDReps: 1,
        gatewayStale,
      });
    },
  );

  it.each([undefined, 'unknown'])(
    'answers 503 for DRep figures with freshness %s',
    async (freshness) => {
      const { controller } = setup({ figuresFreshness: freshness });
      await expect(controller.getMetrics('directory')).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
    },
  );

  it('answers 503 for DRep figures without a pinned network, never indexed metrics', async () => {
    const { controller, read } = setup({ enabled: false });
    await expect(controller.getMetrics('directory')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(read).not.toHaveBeenCalled();
  });
});

describe('live stake page ordering contract', () => {
  const pageFor = (
    values: Array<string | undefined>,
    order: 'asc' | 'desc',
  ) => {
    const data = values.map((value, index) => {
      const hex = `22${index.toString(16).padStart(56, '0')}`;
      return {
        ...row,
        drep_id: credential(hex),
        hex,
        ...(value === undefined
          ? {}
          : {
              live_stake: { lovelace: value, as_of: time, epoch: 1200 },
            }),
      };
    });
    // Equal amounts and absent values use the canonical ID, not input position.
    data.sort((a, b) => (a.drep_id < b.drep_id ? -1 : 1));
    data.forEach((item, index) => {
      const value = values[index];
      if (value === undefined) delete item.live_stake;
      else item.live_stake = { lovelace: value, as_of: time, epoch: 1200 };
    });
    const read = vi.fn().mockResolvedValue({
      ...envelope,
      data,
      pagination: { page: 1, limit: 24, total: data.length, total_pages: 1 },
    });
    const gateway = {
      gatewayDrepDirectorySnapshotNetwork: 'preview',
      readGatewayGovernance: read,
    } as unknown as BlockfrostService;
    return {
      gateway,
      read,
      data,
      query: {
        page: 1,
        limit: 24,
        registration: 'registered' as const,
        sort: 'live_stake' as const,
        order,
      },
    };
  };

  it.each([
    [
      'asc',
      ['0', '9007199254740992', '9007199254740993', undefined, undefined],
    ],
    [
      'desc',
      ['9007199254740993', '9007199254740992', '0', undefined, undefined],
    ],
    ['asc', ['0', '0', undefined]],
    ['desc', ['0', '0', undefined]],
  ] as const)(
    'accepts exact %s amounts, zero, ties and unknowns last',
    async (order, values) => {
      const { gateway, data, query } = pageFor([...values], order);
      await expect(getPinnedDRepPage(gateway, query)).resolves.toMatchObject({
        snapshot: 'capture-token',
        rows: data,
      });
    },
  );

  it('rejects a mismatched snapshot without blocking the live directory', async () => {
    const { gateway, query } = pageFor(['123'], 'asc');
    await expect(
      getPinnedDRepPage(gateway, { ...query, snapshot: 'older-token' }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(getPinnedDRepPage(gateway, query)).resolves.toMatchObject({
      snapshot: 'capture-token',
    });
  });

  it('keeps a registration mismatch from blocking the other scope', async () => {
    const { gateway, read, query, data } = pageFor(['123'], 'asc');
    const retired = {
      ...data[0],
      registered: false,
      retired: true,
      active: false,
    };
    data[0] = retired;
    await expect(getPinnedDRepPage(gateway, query)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    await expect(
      getPinnedDRepPage(gateway, {
        ...query,
        registration: 'registered_or_retired',
      }),
    ).resolves.toMatchObject({ rows: [retired] });
    await expect(getPinnedDRepPage(gateway, query)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('serves the last validated exact page on a timeout, without refreshing its timestamp', async () => {
    const { gateway, read, data, query } = pageFor(['123'], 'asc');
    const clock = vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
    try {
      await getPinnedDRepPage(gateway, query);
      read.mockRejectedValue(
        new GatewayGovernanceUnavailable(
          'drep-directory',
          503,
          'budget_exhausted',
        ),
      );
      await expect(getPinnedDRepPage(gateway, query)).resolves.toMatchObject({
        rows: data,
        freshness: {
          updatedAt: new Date(time).toISOString(),
          gatewayStale: true,
        },
      });
      await expect(getPinnedDRepPage(gateway, query)).resolves.toMatchObject({
        rows: data,
      });
      expect(read).toHaveBeenCalledTimes(2);
      await expect(
        getPinnedDRepPage(gateway, { ...query, order: 'desc' }),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
      await expect(
        getPinnedDRepPage(gateway, {
          ...query,
          registration: 'registered_or_retired',
        }),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
      clock.mockReturnValue(1_000_000 + 15 * 60_000);
      await expect(getPinnedDRepPage(gateway, query)).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
    } finally {
      clock.mockRestore();
    }
  });

  it('retries the gateway five seconds after a failure, not a minute', async () => {
    const { gateway, read, data, query } = pageFor(['123'], 'asc');
    const clock = vi.spyOn(Date, 'now').mockReturnValue(2_000_000);
    try {
      read.mockRejectedValueOnce(
        new GatewayGovernanceUnavailable('drep-directory', 503),
      );
      await expect(getPinnedDRepPage(gateway, query)).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
      clock.mockReturnValue(2_000_000 + 4_999);
      await expect(getPinnedDRepPage(gateway, query)).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
      expect(read).toHaveBeenCalledTimes(1);
      clock.mockReturnValue(2_000_000 + 5_000);
      await expect(getPinnedDRepPage(gateway, query)).resolves.toMatchObject({
        rows: data,
      });
      expect(read).toHaveBeenCalledTimes(2);
    } finally {
      clock.mockRestore();
    }
  });

  it('serves every saved filter while a failure holds the gateway', async () => {
    const { gateway, read, data, query } = pageFor(['123'], 'asc');
    const clock = vi.spyOn(Date, 'now').mockReturnValue(3_000_000);
    try {
      await getPinnedDRepPage(gateway, query);
      const retiredQuery = {
        ...query,
        registration: 'registered_or_retired' as const,
      };
      await getPinnedDRepPage(gateway, retiredQuery);
      expect(read).toHaveBeenCalledTimes(2);
      // A 429 is transient: the failing query serves its saved page too.
      read.mockRejectedValue(
        new GatewayGovernanceUnavailable('drep-directory', 429),
      );
      await expect(getPinnedDRepPage(gateway, query)).resolves.toMatchObject({
        rows: data,
        freshness: { gatewayStale: true },
      });
      await expect(
        getPinnedDRepPage(gateway, retiredQuery),
      ).resolves.toMatchObject({ rows: data });
      expect(read).toHaveBeenCalledTimes(3);
    } finally {
      clock.mockRestore();
    }
  });

  it('does not hide a non-transient gateway rejection with a saved page', async () => {
    const { gateway, read, query } = pageFor(['123'], 'asc');
    await getPinnedDRepPage(gateway, query);
    read.mockRejectedValue(
      new GatewayGovernanceUnavailable('drep-directory', 403),
    );
    await expect(getPinnedDRepPage(gateway, query)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it.each([
    ['asc', ['2', '1']],
    ['desc', ['1', '2']],
    ['asc', [undefined, '0']],
    ['desc', [undefined, '0']],
  ] as const)(
    'rejects wrong %s amount or null ordering',
    async (order, values) => {
      const { gateway, query } = pageFor([...values], order);
      await expect(getPinnedDRepPage(gateway, query)).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
    },
  );

  it.each(['asc', 'desc'] as const)(
    'rejects reversed ID ties in %s order',
    async (order) => {
      const { gateway, data, query } = pageFor(['0', '0'], order);
      data.reverse();
      await expect(getPinnedDRepPage(gateway, query)).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
    },
  );
});
