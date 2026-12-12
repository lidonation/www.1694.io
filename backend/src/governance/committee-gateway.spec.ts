import { afterEach, describe, expect, it, vi } from 'vitest';
import { Logger } from '@nestjs/common';
import type { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import { bech32 } from 'bech32';
import { validateCommitteeSnapshot } from '../common/committee-epoch.types';
import {
  committeeSnapshotFromGateway,
  hotCredentialAliases,
  COMMITTEE_GATEWAY_SOURCE,
  FAILED_READ_MS,
  committeeInForce,
  loadGatewayCommittees,
  resetCommitteeGatewayCache,
  type GatewayCommittee,
} from './committee-gateway';

const id = (prefix: string, header: number | null, fill: number) =>
  bech32.encode(
    prefix,
    bech32.toWords(
      Buffer.from([
        ...(header === null ? [] : [header]),
        ...Array<number>(28).fill(fill),
      ]),
    ),
    128,
  );
const hot = (fill: number, script = false) =>
  id('cc_hot', script ? 0x03 : 0x02, fill);
const cold = (fill: number) => id('cc_cold', 0x12, fill);

const committee = (over: Partial<GatewayCommittee> = {}): GatewayCommittee => ({
  epoch: 1200,
  no_confidence: false,
  quorum: { numerator: '2', denominator: '3' },
  proposal_id: null,
  members: [
    {
      cold_id: cold(1),
      cold_has_script: false,
      status: 'authorized',
      expiration_epoch: 1300,
      hot_id: hot(11),
      hot_has_script: false,
    },
    {
      cold_id: cold(2),
      cold_has_script: true,
      status: 'resigned',
      expiration_epoch: 1300,
      hot_id: null,
      hot_has_script: null,
    },
  ],
  ...over,
});

describe('committee history from the gateway', () => {
  it('covers every spelling a stored committee vote can carry', () => {
    expect(hotCredentialAliases(hot(11))).toEqual([
      hot(11),
      id('cc_hot', null, 11),
      '0b'.repeat(28),
    ]);
    expect(hotCredentialAliases(hot(12, true))[1]).toBe(
      id('cc_hot_script', null, 12),
    );
    expect(() => hotCredentialAliases(id('cc_hot', null, 11))).toThrow(
      'not CIP-129',
    );
  });

  it('maps an epoch to a snapshot the ingestion boundary accepts', () => {
    const s = committeeSnapshotFromGateway(
      committee(),
      'preview',
      1200,
      new Map(),
    );
    expect(validateCommitteeSnapshot(s, 'preview')).toBe(s);
    expect(s).toMatchObject({
      source: COMMITTEE_GATEWAY_SOURCE,
      expectedMemberCount: 2,
      confidence: 'normal',
      thresholdNumerator: 2,
      thresholdDenominator: 3,
    });
    expect(s.members[0]).toMatchObject({
      coldCredential: cold(1),
      hotCredential: hot(11),
      resigned: false,
      expirationEpoch: 1300,
    });
    expect(s.members[0].voterAliases).toHaveLength(3);
    expect(s.members[1]).toMatchObject({
      hotCredential: null,
      voterAliases: [],
      resigned: true,
    });
  });

  it('keeps hot keys from vote epochs so rotated votes still resolve', () => {
    const earlier = new Map([[cold(1), new Set(hotCredentialAliases(hot(9)))]]);
    const s = committeeSnapshotFromGateway(
      committee(),
      'preview',
      1200,
      earlier,
    );
    expect(s.members[0].voterAliases).toEqual(
      expect.arrayContaining([...hotCredentialAliases(hot(9)), hot(11)]),
    );
    expect(s.members[0].voterAliases).toHaveLength(6);
    // A resigned member keeps the identifiers its earlier votes used.
    const resigned = committeeSnapshotFromGateway(
      committee(),
      'preview',
      1200,
      new Map([[cold(2), new Set([hot(8)])]]),
    );
    expect(resigned.members[1].voterAliases).toEqual([hot(8)]);
  });

  it('uses the quorum as the smallest integer fraction', () => {
    const s = committeeSnapshotFromGateway(
      committee({ quorum: { numerator: '670000', denominator: '1000000' } }),
      'mainnet',
      1200,
      new Map(),
    );
    expect([s.thresholdNumerator, s.thresholdDenominator]).toEqual([67, 100]);
  });

  it('returns a state of no confidence without members or quorum', () => {
    const s = committeeSnapshotFromGateway(
      committee({ no_confidence: true, quorum: null, members: [] }),
      'preview',
      1200,
      new Map(),
    );
    expect(validateCommitteeSnapshot(s, 'preview')).toMatchObject({
      confidence: 'no_confidence',
      expectedMemberCount: 0,
      thresholdNumerator: null,
    });
  });

  it.each([
    ['another epoch', committee({ epoch: 1199 })],
    ['no committee', committee({ quorum: null })],
    [
      'quorum above one',
      committee({ quorum: { numerator: '4', denominator: '3' } }),
    ],
    [
      'zero denominator',
      committee({ quorum: { numerator: '0', denominator: '0' } }),
    ],
    [
      'oversized quorum',
      committee({ quorum: { numerator: '1', denominator: '4294967296' } }),
    ],
    [
      'no confidence with members',
      committee({ no_confidence: true, quorum: null }),
    ],
  ])('refuses %s rather than guess', (_, value) => {
    expect(() =>
      committeeSnapshotFromGateway(value, 'preview', 1200, new Map()),
    ).toThrow();
  });

  it('lets the ingestion boundary refuse a hot key shared by two members', () => {
    const shared = committee();
    shared.members[1] = {
      ...shared.members[1],
      status: 'authorized',
      hot_id: hot(11),
    };
    expect(() =>
      validateCommitteeSnapshot(
        committeeSnapshotFromGateway(shared, 'preview', 1200, new Map()),
        'preview',
      ),
    ).toThrow('Incomplete or invalid committee epoch snapshot');
  });
});

describe('direct committee reads', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });
  const quiet = () =>
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  const envelope = (data: unknown, epoch = 30) => ({
    source: 'dbsync' as const,
    epoch,
    block_height: 1,
    slot: 1,
    updated_at: '2026-12-05T00:00:00Z',
    freshness: 'current' as 'current' | 'stale',
    data,
  });
  const at = (epoch: number, hotFill: number) => ({
    ...committee(),
    epoch,
    members: [{ ...committee().members[0], hot_id: hot(hotFill) }],
  });
  function chainWith(read: (route: string, q?: { epoch?: number }) => unknown) {
    return {
      readGatewayGovernance: vi.fn((route: string, q?: { epoch?: number }) =>
        Promise.resolve().then(() => read(route, q)),
      ),
    } as unknown as BlockfrostService & {
      readGatewayGovernance: ReturnType<typeof vi.fn>;
    };
  }
  const live = (network = 'preview', fail = new Set<number>()) =>
    chainWith((route, q) => {
      if (route === 'tip') return envelope({ network });
      if (fail.has(q.epoch)) throw new Error('503');
      return envelope(at(q.epoch, q.epoch), 30);
    });

  it('resolves a vote cast with an earlier hot key to its member', async () => {
    const chain = live();
    const out = await loadGatewayCommittees(
      chain,
      'preview',
      [12],
      [{ vote_epoch: 10 }, { vote_epoch: 12 }, { vote_epoch: null }],
    );
    const member = out.get(12).members[0];
    expect(member.hotCredential).toBe(hot(12));
    expect(member.voterAliases).toEqual(
      expect.arrayContaining([hot(10), id('cc_hot', null, 10), hot(12)]),
    );
    expect(
      chain.readGatewayGovernance.mock.calls.map((c) => c[1]?.epoch),
    ).toEqual([undefined, 12, 10]);
  });

  it('never uses hot keys from after the evaluation epoch', async () => {
    const out = await loadGatewayCommittees(
      live(),
      'preview',
      [12],
      [{ vote_epoch: 13 }],
    );
    expect(out.get(12).members[0].voterAliases).not.toContain(hot(13));
  });

  it('caches closed epochs and the network, re-reading nothing on the next request', async () => {
    const chain = live();
    await loadGatewayCommittees(chain, 'preview', [12], []);
    await loadGatewayCommittees(chain, 'preview', [12], []);
    expect(chain.readGatewayGovernance).toHaveBeenCalledTimes(2);
  });

  it('reads nothing from a gateway on another network', async () => {
    const chain = live('mainnet');
    await expect(
      loadGatewayCommittees(chain, 'preview', [12], []),
    ).resolves.toEqual(new Map());
    expect(chain.readGatewayGovernance).toHaveBeenCalledTimes(1);
  });

  it('leaves out an epoch the gateway cannot answer and retries it after a short wait', async () => {
    quiet();
    vi.useFakeTimers({ toFake: ['Date'] });
    const fail = new Set([12]);
    const chain = live('preview', fail);
    const first = await loadGatewayCommittees(chain, 'preview', [11, 12], []);
    expect([...first.keys()]).toEqual([11]);
    fail.clear();
    // Within the window the failure is remembered: one timeout per window, not per request.
    const cached = await loadGatewayCommittees(chain, 'preview', [11, 12], []);
    expect([...cached.keys()]).toEqual([11]);
    expect(chain.readGatewayGovernance).toHaveBeenCalledTimes(3);
    vi.advanceTimersByTime(FAILED_READ_MS + 1);
    const second = await loadGatewayCommittees(chain, 'preview', [11, 12], []);
    expect([...second.keys()].sort()).toEqual([11, 12]);
  });

  it('leaves an evaluation epoch out when a vote epoch it needs aliases from is unanswered', async () => {
    const warn = quiet();
    const out = await loadGatewayCommittees(
      live('preview', new Set([10])),
      'preview',
      [12],
      [{ vote_epoch: 10 }],
    );
    // Without epoch 10 a vote cast with its since-rotated key would silently stop resolving.
    expect(out.has(12)).toBe(false);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('vote epoch 10 is unanswered'),
    );
  });

  it('logs an unreachable tip and retries it only after a short wait', async () => {
    const warn = quiet();
    vi.useFakeTimers({ toFake: ['Date'] });
    let down = true;
    const chain = chainWith((route, q) => {
      if (route === 'tip') {
        if (down) throw new Error('timeout');
        return envelope({ network: 'preview' });
      }
      return envelope(at(q.epoch, q.epoch), 30);
    });
    expect(await loadGatewayCommittees(chain, 'preview', [12], [])).toEqual(
      new Map(),
    );
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('Gateway tip unavailable'),
    );
    down = false;
    await loadGatewayCommittees(chain, 'preview', [12], []);
    expect(chain.readGatewayGovernance).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(FAILED_READ_MS + 1);
    const out = await loadGatewayCommittees(chain, 'preview', [12], []);
    expect([...out.keys()]).toEqual([12]);
  });

  describe('the committee in force, which decides sign-in and seats', () => {
    const atTip = (tip: number, freshness: 'current' | 'stale') =>
      chainWith((route, q) => ({
        ...(route === 'tip'
          ? envelope({ network: 'preview' }, tip)
          : envelope(at(q.epoch, q.epoch), tip)),
        freshness,
      }));

    it('is unavailable for an open epoch read at a stale tip, which pages still show', async () => {
      const chain = atTip(12, 'stale');
      await expect(committeeInForce(chain, 12)).resolves.toBeNull();
      resetCommitteeGatewayCache(chain);
      const shown = await loadGatewayCommittees(chain, 'preview', [12], []);
      expect(shown.get(12)?.members[0].hotCredential).toBe(hot(12));
    });

    it('answers for an open epoch at a current tip', async () => {
      const chain = atTip(12, 'current');
      expect((await committeeInForce(chain, 12))?.members[0].hot_id).toBe(
        hot(12),
      );
    });

    it('answers for an epoch a stale tip has already passed', async () => {
      const chain = atTip(30, 'stale');
      expect((await committeeInForce(chain, 12))?.members[0].hot_id).toBe(
        hot(12),
      );
    });
  });
});
