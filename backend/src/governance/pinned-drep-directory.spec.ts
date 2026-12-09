import { Logger, ServiceUnavailableException } from '@nestjs/common';
import { GatewayGovernanceUnavailable } from '../blockfrost/gateway-governance';
import { ConfigService } from '@nestjs/config';
import { bech32 } from 'bech32';
import type { DataSource } from 'typeorm';
import { describe, expect, it, vi } from 'vitest';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import type { Metrics } from '../common/types';
import { MiscellaneousController } from '../miscellaneous/miscellaneous.controller';
import { MiscellaneousService } from '../miscellaneous/miscellaneous.service';
import { GovernanceService } from './governance.service';
import { TOTAL_LIVE_STAKE_SQL } from './drep-stake.util';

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
    changedBlock?: boolean;
    figuresUnavailable?: boolean;
    figuresOnAnotherCapture?: boolean;
    wrongNetwork?: boolean;
    badPage?: boolean;
    missingLocalFreshness?: boolean;
    gate?: Promise<void>;
  } = {},
) {
  const query = vi.fn((sql: string): Promise<unknown> => {
    if (sql === TOTAL_LIVE_STAKE_SQL)
      return Promise.resolve([{ total_lovelace: '13000000' }]);
    if (sql.includes('sync_state'))
      return Promise.resolve([
        {
          updated_at: opts.missingLocalFreshness ? null : localTime,
          epoch: 1198,
        },
      ]);
    if (sql.includes('FROM drep_delegators'))
      return Promise.resolve([
        {
          drep_id: legacyKey,
          stake_address: 'stake1',
          amount_lovelace: '13000000',
        },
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
      return opts.figuresOnAnotherCapture
        ? { ...figures, snapshot: 'different-capture' }
        : figures;
    }
    if (params.page) {
      const page = Number(params.page);
      const limit = Number(params.limit);
      // The gateway reads the page as an unsigned 32-bit number.
      if (page > 0xffff_ffff) throw new Error('Request failed with status 400');
      return {
        ...envelope,
        network: opts.wrongNetwork ? 'mainnet' : 'preview',
        data: page <= 6 ? [params.credential === 'script' ? script : row] : [],
        pagination: {
          page: opts.badPage ? page + 1 : page,
          limit,
          total: 6,
          total_pages: Math.ceil(6 / limit),
        },
      };
    }
    if (params.after)
      return {
        ...envelope,
        block_hash: opts.changedBlock ? 'c'.repeat(64) : envelope.block_hash,
        data: [script],
        next_cursor: null,
      };
    return {
      ...envelope,
      network: opts.wrongNetwork ? 'mainnet' : 'preview',
      data: [row],
      next_cursor: 'cursor-with-original-capture',
    };
  });
  const chain = {
    gatewayDrepDirectorySnapshotNetwork:
      opts.enabled === false ? null : 'preview',
    readGatewayGovernance: read,
    getLatestBlock: vi.fn().mockResolvedValue({ epoch: 1201 }),
  } as unknown as BlockfrostService;
  const service = new GovernanceService(db, new ConfigService(), chain);
  const misc = new MiscellaneousService(
    db,
    chain,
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
  it('reads one arbitrary numbered page and joins only its credential aliases, not gateway balances', async () => {
    const { service, read, query, find } = setup();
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
      updatedAt: new Date(localTime).toISOString(),
      pagination: { page: 4, perPage: 1, total: 6, totalPages: 6 },
      data: [
        {
          view: keyId,
          live_stake: 13,
          voting_power: 4,
          isClaimed: true,
          governance_vote_count: 5,
        },
      ],
    });
    expect(read.mock.calls.map(([route, params]) => [route, params])).toEqual([
      ['drep-directory', { page: 4, limit: 1, status: 'active' }],
    ]);
    expect(find).toHaveBeenCalledWith(
      expect.objectContaining({ where: { drepId: expect.anything() } }),
    );
    expect(query.mock.calls).toContainEqual([
      expect.stringContaining('WHERE drep_id=ANY'),
      [expect.arrayContaining([keyId, legacyKey])],
    ]);
    expect(
      query.mock.calls.some(([sql]) => sql.includes('FROM proposal_votes')),
    ).toBe(false);
  });

  it('uses gateway provenance and hides unverified local stake when the sync marker is missing', async () => {
    const { service, query } = setup({ missingLocalFreshness: true });
    const list = await service.getAllDReps('', 1, 1);
    expect(list).toMatchObject({
      epoch: 1199,
      chainEpoch: 1200,
      updatedAt: new Date(time).toISOString(),
      data: [{ view: keyId, live_stake: null, voting_power: 4 }],
    });
    expect(
      query.mock.calls.some(([sql]) => sql.includes('FROM drep_delegators')),
    ).toBe(false);
    await expect(service.getAllDReps('', 1, 1, 'live_stake')).rejects.toThrow(
      'Live stake is unavailable.',
    );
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

  it('holds a failed numbered page for a minute and keeps the reason out of the 503', async () => {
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

  it('uses a standalone figures read for Home and Directory, keeping Home-only context local', async () => {
    const { controller, read, indexedMetrics } = setup();
    const [home, directory, general] = await Promise.all([
      controller.getMetrics('home'),
      controller.getMetrics('directory'),
      controller.getMetrics(),
    ]);
    expect(home).toMatchObject({
      totalActiveDReps: 1,
      totalRegisteredDReps: 2,
      totalVotingPower: 11,
      totalLiveStake: 13,
      liveProposals: 3,
      treasury: indexedMetrics.treasury,
      epoch: 1199,
    });
    expect(directory).toMatchObject({
      totalActiveDReps: 1,
      totalLiveStake: 13,
      totalRegisteredStakeAddresses: 12,
    });
    expect(general).toBe(indexedMetrics);
    expect(read.mock.calls.map(([route, params]) => [route, params])).toEqual([
      ['drep-directory/figures', {}],
    ]);
  });

  it.each([{ figuresUnavailable: true }, { wrongNetwork: true }])(
    'answers 503 on both scopes without fetching rows: %j',
    async (options) => {
      const { controller, read } = setup(options);
      await expect(controller.getMetrics('directory')).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
      await expect(controller.getMetrics('home')).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
      expect(read.mock.calls.map(([route, params]) => [route, params])).toEqual(
        [['drep-directory/figures', {}]],
      );
    },
  );

  it('restarts an evicted capture once and discards its rows', async () => {
    const { service, read } = setup();
    read
      .mockResolvedValueOnce({
        ...envelope,
        data: [script],
        next_cursor: 'evicted',
      })
      .mockRejectedValueOnce(
        new GatewayGovernanceUnavailable('drep-directory', 409),
      );
    const list = await service.getAllDReps('', 1, 24, 'live_stake');
    expect(list.pagination.total).toBe(2);
    expect(read.mock.calls.map(([, q]) => q.after)).toEqual([
      undefined,
      'evicted',
      undefined,
      'cursor-with-original-capture',
      undefined,
    ]);
  });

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

  it('keeps the verified cursor walk for unsupported sorts and preserves scoped figures', async () => {
    const {
      service,
      controller,
      existingMetrics,
      read,
      query,
      indexedMetrics,
    } = setup();
    const [list, metrics] = await Promise.all([
      service.getAllDReps('', 1, 24, 'governance_vote_count', 'desc'),
      controller.getMetrics('directory'),
    ]);
    expect(list).toMatchObject({
      epoch: 1199,
      chainEpoch: 1200,
      updatedAt: new Date(localTime).toISOString(),
      pagination: { total: 2 },
      data: [
        {
          view: keyId,
          governance_vote_count: 5,
          delegation_vote_count: 9,
          voting_power: 4,
          live_stake: 13,
          isClaimed: true,
        },
        {
          view: scriptId,
          governance_vote_count: 2,
          delegation_vote_count: 3,
          live_stake: null,
          isClaimed: false,
          active: false,
        },
      ],
    });
    expect(metrics).toMatchObject({
      epoch: 1199,
      chainEpoch: 1200,
      updatedAt: new Date(time).toISOString(),
      totalRegisteredDReps: 2,
      totalActiveDReps: 1,
      totalRegisteredStakeAddresses: 12,
      totalLiveStake: 13,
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
    expect(await controller.getMetrics()).toBe(indexedMetrics);
    expect(read.mock.calls.map(([route, params]) => [route, params])).toEqual([
      ['drep-directory', { limit: 100 }],
      ['drep-directory/figures', {}],
      ['drep-directory', { after: 'cursor-with-original-capture', limit: 100 }],
      ['drep-directory/figures', { snapshot: 'capture-token' }],
    ]);
    expect(
      query.mock.calls.some(([sql]) => sql.includes('FROM proposal_votes')),
    ).toBe(false);
  });

  it.each([
    { changedBlock: true },
    { figuresUnavailable: true },
    { figuresOnAnotherCapture: true },
    { wrongNetwork: true },
  ])('discards the whole capture and answers 503 on %j', async (options) => {
    const { service, read } = setup(options);
    await expect(
      service.getAllDReps('', 1, 24, 'live_stake'),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    const completed = read.mock.calls.length;
    await expect(
      service.getAllDReps('', 1, 24, 'live_stake'),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(read).toHaveBeenCalledTimes(completed);
  });

  it('restarts at the first page after a failed capture expires', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const options = { changedBlock: true };
      const { service, read } = setup(options);
      await expect(
        service.getAllDReps('', 1, 24, 'live_stake'),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
      options.changedBlock = false;
      vi.setSystemTime(Date.now() + 60_001);
      expect(
        (await service.getAllDReps('', 1, 24, 'live_stake')).pagination.total,
      ).toBe(2);
      expect(read.mock.calls[2]?.slice(0, 2)).toEqual([
        'drep-directory',
        { limit: 100 },
      ]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('serves the last complete capture while an expired one refreshes', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const options: { gate?: Promise<void> } = {};
      const { service, read } = setup(options);
      expect(
        (await service.getAllDReps('', 1, 24, 'live_stake')).pagination.total,
      ).toBe(2);
      let release = () => {};
      options.gate = new Promise((resolve) => (release = resolve));
      vi.setSystemTime(Date.now() + 5 * 60_000 + 1);
      expect(
        (await service.getAllDReps('', 1, 24, 'live_stake')).pagination.total,
      ).toBe(2);
      expect(read).toHaveBeenCalledTimes(4);
      release();
    } finally {
      vi.useRealTimers();
    }
  });

  it('never sends the gateway a page number it would refuse, so one request cannot back off the native page', async () => {
    const { service, read } = setup();
    const beyond = await service.getAllDReps('', 2 ** 32, 1);
    expect(beyond).toMatchObject({ data: [], pagination: { page: 2 ** 32 } });
    expect(read.mock.calls.some(([, params]) => 'page' in params)).toBe(false);
    read.mockClear();
    await service.getAllDReps('', 1, 1);
    expect(read.mock.calls.map(([route, params]) => [route, params])).toEqual([
      ['drep-directory', { page: 1, limit: 1 }],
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
      expect(await controller.getMetrics('home')).toMatchObject({
        totalActiveDReps: 1,
      });
      expect(read).toHaveBeenCalledTimes(2);
      release();
    } finally {
      vi.useRealTimers();
    }
  });

  it('logs why a native capture was discarded', async () => {
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});
    try {
      const { service } = setup({ changedBlock: true });
      await expect(
        service.getAllDReps('', 1, 24, 'live_stake'),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('(Inconsistent gateway directory capture)'),
      );
    } finally {
      warn.mockRestore();
    }
  });

  it('reuses the local live stake across directory figure requests', async () => {
    const { controller, query } = setup();
    await controller.getMetrics('directory');
    await controller.getMetrics('directory');
    expect(
      query.mock.calls.filter(([sql]) => sql === TOTAL_LIVE_STAKE_SQL),
    ).toHaveLength(1);
  });

  it('answers 503 for DRep figures without a pinned network, never indexed metrics', async () => {
    const { controller, read } = setup({ enabled: false });
    await expect(controller.getMetrics('directory')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    await expect(controller.getMetrics('home')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(read).not.toHaveBeenCalled();
  });
});
