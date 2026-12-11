import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpException } from '@nestjs/common';
import { bech32 } from 'bech32';
import { GatewayGovernanceUnavailable } from 'src/blockfrost/gateway-governance';
import type { GatewayAction } from 'src/governance/gateway-actions';
import { NotificationsService } from './notifications.service';

const hash = (c: string) => c.repeat(64).slice(0, 64);
const credential = (c: string) => c.repeat(56).slice(0, 56);
const drep = (c: string) =>
  bech32.encode(
    'drep',
    bech32.toWords(Buffer.from(`22${credential(c)}`, 'hex')),
    128,
  );
const NOW = Date.UTC(2026, 1, 6, 12);
const iso = (minutesAgo: number) =>
  new Date(NOW - minutesAgo * 60_000).toISOString().replace('.000', '');
const vote = (
  voter: string,
  target: string,
  minutesAgo: number,
  choice = 'yes',
) => ({
  tx_hash: hash(String(minutesAgo)),
  cert_index: 0,
  proposal_id: `gov_action1${target}`,
  proposal_tx_hash: hash(target),
  proposal_cert_index: 0,
  voter_role: 'drep',
  voter,
  voter_has_script: false,
  vote: choice,
  counted: true,
  epoch: 20,
  slot: 1_000_000 - minutesAgo,
  voted_at: iso(minutesAgo),
  anchor_url: null,
  anchor_hash: null,
  voting_power: '1',
  power_epoch: 20,
});
const envelope = (data: unknown[], next_cursor: string | null = null) => ({
  source: 'dbsync',
  epoch: 20,
  block_height: 1,
  slot: 1,
  updated_at: iso(1),
  data,
  next_cursor,
});
const action = (c: string): GatewayAction => ({
  id: `gov_action1${c}`,
  tx_hash: hash(c),
  cert_index: 0,
  governance_type: 'info_action',
  status: 'voting_open',
  deposit: '1',
  return_address: null,
  submitted_epoch: 1,
  submitted_at: null,
  expiration: 25,
  ratified_epoch: null,
  enacted_epoch: null,
  dropped_epoch: null,
  expired_epoch: null,
  anchor_url: 'https://example.org/a.json',
  anchor_hash: hash('f'),
});

function fixture(pages: Record<string, unknown> | Error, lastSync = iso(60)) {
  const signatures = [
    {
      id: 1,
      stakeKey: 'stake_test1alice',
      voterId: null,
      lastSignedIn: new Date(NOW),
    },
    {
      id: 2,
      stakeKey: 'stake_test1bob',
      voterId: null,
      lastSignedIn: new Date(NOW),
    },
    {
      id: 3,
      stakeKey: 'stake_test1dave',
      voterId: drep('a'),
      lastSignedIn: new Date(NOW),
    },
    {
      id: 4,
      stakeKey: 'stake_test1idle',
      voterId: null,
      lastSignedIn: new Date(NOW - 30 * 86_400_000),
    },
  ];
  const delegations: Record<string, string | null> = {
    stake_test1alice: drep('a'),
    stake_test1bob: drep('b'),
    stake_test1dave: drep('a'),
    stake_test1idle: drep('a'),
  };
  const notifications = {
    createNotification: vi.fn((value: unknown) => Promise.resolve(value)),
    findOlderThan: vi.fn().mockResolvedValue([]),
  };
  const signatureRepository = {
    findAll: vi.fn().mockResolvedValue(signatures),
    findById: vi.fn((id: number) =>
      Promise.resolve(signatures.find((s) => s.id === id)),
    ),
  };
  const synctime = {
    getLatest: vi
      .fn()
      .mockResolvedValue(lastSync ? [{ lastSyncTime: lastSync }] : []),
    updateSyncTime: vi.fn().mockResolvedValue(undefined),
  };
  const chain = {
    readGatewayGovernance: vi.fn(
      (_route: string, query: Record<string, string>) =>
        pages instanceof Error
          ? Promise.reject(pages)
          : Promise.resolve(pages[query.after ?? '']),
    ),
    getStakeAddressInfo: vi.fn((address: string) =>
      Promise.resolve({ drep_id: delegations[address] }),
    ),
  };
  const actions = [action('c'), action('d')];
  const gateway = {
    byIds: vi.fn((refs: readonly string[]) =>
      Promise.resolve(
        new Map(
          actions
            .map((a) => [`${a.tx_hash}#${a.cert_index}`, a] as const)
            .filter(([ref]) => refs.includes(ref)),
        ),
      ),
    ),
    anchor: vi.fn((a: GatewayAction) =>
      Promise.resolve({
        state: 'match',
        document: { body: { title: `Title ${a.id.slice(-1)}` } },
      }),
    ),
  };
  const service = new NotificationsService(
    notifications as never,
    signatureRepository as never,
    synctime as never,
    chain as never,
    gateway as never,
  );
  return { service, notifications, synctime, chain, gateway };
}

beforeEach(() => vi.useFakeTimers({ now: NOW }));
afterEach(() => vi.useRealTimers());

describe('hourly DRep vote notifications from the gateway', () => {
  it('notifies active delegators of new votes by their DRep, with the action title', async () => {
    const { service, notifications, synctime, chain } = fixture({
      '': envelope(
        [vote(drep('a'), 'c', 5, 'no'), vote(drep('b'), 'd', 10)],
        'c1',
      ),
      c1: envelope([vote(drep('a'), 'd', 90)], 'c2'),
    });
    await service.processVoteNotifications();
    expect(chain.readGatewayGovernance).toHaveBeenCalledTimes(2);
    expect(chain.readGatewayGovernance).toHaveBeenCalledWith('votes', {
      voter_role: 'drep',
      order: 'desc',
      limit: 100,
    });
    const created = notifications.createNotification.mock.calls.map(
      ([value]) =>
        value as { recipient: number; message: string; title: string },
    );
    expect(created.map((n) => n.recipient).sort()).toEqual([1, 2]);
    const alice = created.find((n) => n.recipient === 1);
    expect(alice.title).toBe('Proposal Vote');
    expect(alice.message).toContain('voted no on');
    expect(alice.message).toContain('Title c');
    expect(alice.message).toContain(`/dreps/${drep('a')}`);
    expect(synctime.updateSyncTime).toHaveBeenCalledWith(new Date(iso(5)));
  });

  it('skips a malformed vote row and still notifies the valid ones', async () => {
    const { service, notifications, synctime } = fixture({
      '': envelope([
        { ...vote(drep('b'), 'd', 3), proposal_cert_index: '0' },
        vote(drep('a'), 'c', 5, 'no'),
      ]),
    });
    await service.processVoteNotifications();
    const recipients = notifications.createNotification.mock.calls.map(
      ([value]) => (value as { recipient: number }).recipient,
    );
    expect(recipients).toEqual([1]);
    expect(synctime.updateSyncTime).toHaveBeenCalledWith(new Date(iso(5)));
  });

  it('defers the run when a whole page is unreadable instead of walking the history past it', async () => {
    const { service, notifications, synctime, chain } = fixture({
      '': envelope(
        [{ ...vote(drep('a'), 'c', 5), voted_at: 'yesterday' }],
        'older',
      ),
      older: envelope([vote(drep('a'), 'd', 6)]),
    });
    await service.processVoteNotifications();
    expect(chain.readGatewayGovernance).toHaveBeenCalledTimes(1);
    expect(notifications.createNotification).not.toHaveBeenCalled();
    expect(synctime.updateSyncTime).not.toHaveBeenCalled();
  });

  it('skips the DRep itself and signers inactive for two weeks', async () => {
    const { service, chain } = fixture({
      '': envelope([vote(drep('a'), 'c', 5)]),
    });
    await service.processVoteNotifications();
    const asked = chain.getStakeAddressInfo.mock.calls.map(([a]) => a);
    expect(asked).not.toContain('stake_test1idle');
  });

  it('reads nothing more and notifies no one when no DRep voted since the last run', async () => {
    const { service, notifications, chain, synctime } = fixture({
      '': envelope([vote(drep('a'), 'c', 120)], 'c1'),
    });
    await service.processVoteNotifications();
    expect(chain.readGatewayGovernance).toHaveBeenCalledTimes(1);
    expect(chain.getStakeAddressInfo).not.toHaveBeenCalled();
    expect(notifications.createNotification).not.toHaveBeenCalled();
    expect(synctime.updateSyncTime).toHaveBeenCalledWith(new Date(iso(60)));
  });

  it('moves the watermark to the newest vote read, not the gateway sync time', async () => {
    const { service, synctime } = fixture({
      '': envelope([vote(drep('a'), 'c', 30)]),
    });
    await service.processVoteNotifications();
    // The gateway synced at iso(1); a block indexed later may still be older.
    expect(synctime.updateSyncTime).toHaveBeenCalledWith(new Date(iso(30)));
  });

  it('treats a stake address the provider rejects as undelegated, without holding back the others', async () => {
    const { service, notifications, synctime, chain } = fixture({
      '': envelope([vote(drep('b'), 'c', 5)]),
    });
    chain.getStakeAddressInfo.mockRejectedValueOnce(
      new HttpException('Invalid address', 400),
    );
    await service.processVoteNotifications();
    const created = notifications.createNotification.mock.calls.map(
      ([value]) => (value as { recipient: number }).recipient,
    );
    expect(created).toEqual([2]);
    expect(synctime.updateSyncTime).toHaveBeenCalledWith(new Date(iso(5)));
  });

  it('logs once, notifies no one and keeps the watermark when the gateway fails', async () => {
    const { service, notifications, synctime } = fixture(
      new GatewayGovernanceUnavailable('votes', 503),
    );
    const warn = vi
      .spyOn(service['logger'], 'warn')
      .mockImplementation(() => undefined);
    await service.processVoteNotifications();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(notifications.createNotification).not.toHaveBeenCalled();
    expect(synctime.updateSyncTime).not.toHaveBeenCalled();
  });

  it('marks nothing notified when a delegation cannot be read', async () => {
    const { service, notifications, synctime, chain } = fixture({
      '': envelope([vote(drep('a'), 'c', 5)]),
    });
    chain.getStakeAddressInfo.mockRejectedValueOnce(new Error('offline'));
    vi.spyOn(service['logger'], 'warn').mockImplementation(() => undefined);
    await service.processVoteNotifications();
    expect(notifications.createNotification).not.toHaveBeenCalled();
    expect(synctime.updateSyncTime).not.toHaveBeenCalled();
  });

  it('starts from the last hour on a first run instead of the whole vote history', async () => {
    const { service, notifications, chain } = fixture(
      {
        '': envelope(
          [vote(drep('a'), 'c', 30), vote(drep('a'), 'd', 200)],
          'c1',
        ),
      },
      null,
    );
    await service.processVoteNotifications();
    expect(chain.readGatewayGovernance).toHaveBeenCalledTimes(1);
    expect(notifications.createNotification).toHaveBeenCalledTimes(1);
  });

  it('keeps the plain message when the action title is unknown', async () => {
    const { service, notifications, gateway } = fixture({
      '': envelope([vote(drep('a'), 'c', 5)]),
    });
    gateway.byIds.mockRejectedValue(new Error('offline'));
    vi.spyOn(service['logger'], 'warn').mockImplementation(() => undefined);
    await service.processVoteNotifications();
    const [[value]] = notifications.createNotification.mock.calls as [
      [{ message: string }],
    ];
    expect(value.message).toContain('on this [proposal]');
  });
});

it('does not drop the backlog after fifty gateway pages', async () => {
  const pages = Object.fromEntries(
    Array.from({ length: 51 }, (_, i) => [
      i === 0 ? '' : `page${i}`,
      envelope([vote(drep('a'), 'c', i + 1)], i < 50 ? `page${i + 1}` : null),
    ]),
  );
  const { service, notifications, chain } = fixture(pages);
  await service.processVoteNotifications();
  expect(chain.readGatewayGovernance).toHaveBeenCalledTimes(51);
  expect(notifications.createNotification).toHaveBeenCalledTimes(51);
});

it('keeps the watermark and sends nothing for a repeated gateway cursor', async () => {
  const { service, notifications, synctime } = fixture({
    '': envelope([vote(drep('a'), 'c', 5)], 'loop'),
    loop: envelope([vote(drep('a'), 'd', 10)], 'loop'),
  });
  vi.spyOn(service['logger'], 'warn').mockImplementation(() => undefined);
  await service.processVoteNotifications();
  expect(notifications.createNotification).not.toHaveBeenCalled();
  expect(synctime.updateSyncTime).not.toHaveBeenCalled();
});
