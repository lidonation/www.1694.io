import { DRep, ScriptHash } from '@emurgo/cardano-serialization-lib-nodejs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Logger } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import type { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import type {
  ChainCache,
  GatewayAction,
  GatewayActions,
} from 'src/governance/gateway-actions';
import { GatewayVotes, type GatewayVoter } from 'src/governance/gateway-votes';
import {
  canonicalActionId,
  ProposalVotesService,
} from './proposal-votes.service';
import { proposalVotesQuerySchema } from './proposal-votes.schemas';
import { bech32 } from 'bech32';

const hash = 'ab'.repeat(32);
const id = `${hash}#0`;
const action: GatewayAction = {
  id: 'gov_action1stored',
  tx_hash: hash,
  cert_index: 0,
  governance_type: 'info_action',
  status: 'ratified',
  deposit: null,
  return_address: null,
  submitted_epoch: 1,
  submitted_at: null,
  expiration: 8,
  ratified_epoch: 5,
  enacted_epoch: null,
  dropped_epoch: null,
  expired_epoch: null,
  anchor_url: null,
  anchor_hash: null,
};
const query = proposalVotesQuerySchema.parse({ body: 'committee' });
const key = (prefix: string, header: number, fill: number) =>
  bech32.encode(
    prefix,
    bech32.toWords(Buffer.from([header, ...Array<number>(28).fill(fill)])),
    128,
  );
const envelope = (data: unknown) => ({
  source: 'dbsync',
  epoch: 30,
  block_height: 1,
  slot: 1,
  updated_at: '2026-12-05T00:00:00Z',
  data,
  next_cursor: null,
});
type Member = {
  cold_id: string;
  cold_has_script: boolean;
  status: string;
  expiration_epoch: number;
  hot_id: string | null;
  hot_has_script: boolean;
};
const member = (fill: number, overrides: Partial<Member> = {}): Member => ({
  cold_id: key('cc_cold', 0x12, fill),
  cold_has_script: false,
  status: 'authorized',
  expiration_epoch: 99,
  hot_id: key('cc_hot', 0x02, fill),
  hot_has_script: false,
  ...overrides,
});
const gateway = (committee: (epoch: number) => unknown) =>
  ({
    readGatewayGovernance: vi.fn((route: string, q?: { epoch: number }) =>
      Promise.resolve().then(() =>
        envelope(
          route === 'tip' ? { network: 'preview' } : committee(q?.epoch ?? 0),
        ),
      ),
    ),
  }) as unknown as BlockfrostService;
const committeeAt = (epoch: number, members: Member[]) => ({
  epoch,
  no_confidence: false,
  quorum: { numerator: '2', denominator: '3' },
  proposal_id: null,
  members,
});
const voter = (
  role: GatewayVoter['voter_role'],
  id: string,
  vote: GatewayVoter['vote'],
  epoch: number,
  overrides: Partial<GatewayVoter> = {},
): GatewayVoter => ({
  voter_role: role,
  voter: id,
  voter_has_script: role === 'spo' ? null : false,
  vote,
  block_time: `2026-01-0${epoch}T00:00:00Z`,
  epoch,
  tx_hash: 'cd'.repeat(32),
  anchor_url: null,
  anchor_hash: null,
  voting_power: role === 'drep' ? '100' : null,
  power_epoch: 5,
  replaced: null,
  name: null,
  ticker: null,
  ...overrides,
});
const tally = (yes: number, no = 0, abstain = 0) => ({ yes, no, abstain });
function service(
  chain: BlockfrostService,
  {
    page = { rows: [], total: 0, counts: tally(0) },
    committee = [] as GatewayVoter[],
    rows = { total: 0, items: [] },
    action: found = action,
  } = {},
) {
  const sql = vi.fn().mockResolvedValue([rows]);
  const actions = {
    findWithPoint: vi.fn((ref: string) =>
      Promise.resolve(
        ref === id
          ? {
              action: found,
              updatedAt: '2026-02-06T00:00:20.000Z',
              epoch: 20,
            }
          : null,
      ),
    ),
  };
  const read = {
    actionVoters: vi.fn(() => Promise.resolve(page)),
    voterCounts: vi.fn((_: GatewayAction, role: string) =>
      Promise.resolve(role === 'drep' ? tally(4, 2) : tally(1)),
    ),
    committeeVoters: vi.fn(() => Promise.resolve(committee)),
  };
  const s = new ProposalVotesService(
    { query: sql } as unknown as DataSource,
    chain,
    actions as unknown as GatewayActions,
    read as unknown as GatewayVotes,
  );
  const parameters = () => sql.mock.calls[0][1] as unknown[];
  return { s, sql, read, parameters };
}
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
describe('action votes from the Cardano gateway', () => {
  it('unknown action is 404, never an empty page or a vote read', async () => {
    const f = service({} as BlockfrostService);
    await expect(f.s.list(`${'cd'.repeat(32)}#1`, query)).rejects.toMatchObject(
      { status: 404 },
    );
    expect(f.read.actionVoters).not.toHaveBeenCalled();
    expect(f.read.committeeVoters).not.toHaveBeenCalled();
  });

  it('answers 503 when the gateway cannot read the voters', async () => {
    vi.stubEnv('COMMITTEE_SNAPSHOT_NETWORK', '');
    for (const method of [
      'actionVoters',
      'voterCounts',
      'committeeVoters',
    ] as const) {
      const f = service({} as BlockfrostService);
      f.read[method].mockRejectedValue(new Error('503'));
      const warn = vi
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      await expect(
        f.s.list(id, proposalVotesQuerySchema.parse({ q: 'x' })),
      ).rejects.toMatchObject({ status: 503 });
      expect(f.sql).not.toHaveBeenCalled();
      // The cached counts and committee reads warn in GatewayVotes; only the
      // uncached voters page is logged here, so a failure warns once.
      if (method === 'actionVoters')
        expect(warn).toHaveBeenCalledExactlyOnceWith(
          `Action votes unavailable for ${action.id} (503)`,
        );
      else expect(warn).not.toHaveBeenCalled();
      warn.mockRestore();
    }
  });

  it('serves a DRep page from one gateway voters page, never a vote walk', async () => {
    vi.stubEnv('COMMITTEE_SNAPSHOT_NETWORK', '');
    const drep = key('drep', 0x22, 3);
    const f = service({} as BlockfrostService, {
      page: {
        rows: [
          voter('drep', drep, 'yes', 5, {
            voting_power: '7',
            replaced: { vote: 'no', epoch: 4 },
            name: 'Ada',
            anchor_url: 'ipfs://why',
            anchor_hash: 'ef'.repeat(32),
          }),
          voter('drep', key('drep', 0x22, 4), 'no', 5, { voting_power: null }),
        ],
        total: 12,
        counts: tally(7, 5),
      },
    });
    const result = await f.s.list(
      id,
      proposalVotesQuerySchema.parse({
        page: '2',
        pageSize: '2',
        sort: 'newest',
      }),
    );
    expect(f.read.actionVoters).toHaveBeenCalledExactlyOnceWith(action, {
      role: 'drep',
      vote: undefined,
      q: '',
      sort: 'newest',
      page: 2,
      limit: 2,
    });
    expect(f.sql).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      id: action.id,
      meta: { totalItems: 12, currentPage: 2, itemsPerPage: 2, totalPages: 6 },
      counts: {
        dreps: { yes: 7, no: 5, abstain: 0, didNotVote: 0 },
        pools: { yes: 1, didNotVote: 0 },
        committee: null,
      },
      committeeState: 'unavailable',
    });
    expect(result.items).toEqual([
      {
        voterId: drep,
        name: 'Ada',
        ticker: null,
        isScript: false,
        vote: 'yes',
        votingPowerLovelace: '7',
        powerEpoch: 5,
        powerSource: 'stored_vote',
        epoch: 5,
        date: '2026-01-05T00:00:00Z',
        txHash: 'cd'.repeat(32),
        rationale: { url: 'ipfs://why', hash: 'ef'.repeat(32) },
        replacedVote: { vote: 'no', epoch: 4 },
      },
      expect.objectContaining({
        vote: 'no',
        votingPowerLovelace: null,
        powerEpoch: null,
        powerSource: null,
      }),
    ]);
    // The unfiltered page counts its own tab; only the other tab is counted.
    expect(f.read.voterCounts).toHaveBeenCalledExactlyOnceWith(action, 'spo');
  });

  it('passes filters to the gateway and keeps every tab count unfiltered', async () => {
    vi.stubEnv('COMMITTEE_SNAPSHOT_NETWORK', '');
    const f = service({} as BlockfrostService, {
      page: {
        rows: [voter('spo', 'pool1x', 'abstain', 5, { ticker: 'ADA' })],
        total: 1,
        counts: tally(0, 0, 1),
      },
    });
    const result = await f.s.list(
      id,
      proposalVotesQuerySchema.parse({
        body: 'pools',
        vote: 'abstain',
        q: ' ada ',
      }),
    );
    expect(f.read.actionVoters).toHaveBeenCalledExactlyOnceWith(
      action,
      expect.objectContaining({ role: 'spo', vote: 'abstain', q: 'ada' }),
    );
    expect(
      f.read.voterCounts.mock.calls.map(([, role]) => role).sort(),
    ).toEqual(['drep', 'spo']);
    expect(result).toMatchObject({
      meta: { totalItems: 1 },
      counts: { dreps: { yes: 4, no: 2 }, pools: { yes: 1, abstain: 0 } },
      items: [{ voterId: 'pool1x', ticker: 'ADA', isScript: null }],
    });
  });

  it('decodes the script flag when the gateway row carries none', async () => {
    vi.stubEnv('COMMITTEE_SNAPSHOT_NETWORK', '');
    const script = ScriptHash.from_hex('11'.repeat(28));
    const drep = DRep.new_script_hash(script);
    const voterId = drep.to_bech32(true);
    drep.free();
    script.free();
    const f = service({} as BlockfrostService, {
      page: {
        rows: [voter('drep', voterId, 'yes', 5, { voter_has_script: null })],
        total: 1,
        counts: tally(1),
      },
    });
    expect(
      (await f.s.list(id, proposalVotesQuerySchema.parse({}))).items[0]
        .isScript,
    ).toBe(true);
  });

  it('missing membership is explicitly unavailable rather than a false zero', async () => {
    vi.stubEnv('COMMITTEE_SNAPSHOT_NETWORK', 'preview');
    const f = service(
      gateway(() => {
        throw new Error('503');
      }),
    );
    expect(await f.s.list(id, query)).toMatchObject({
      committeeState: 'unavailable',
      counts: { committee: null, dreps: { yes: 4 } },
      items: [],
    });
    expect(f.read.actionVoters).not.toHaveBeenCalled();
    expect(f.sql).not.toHaveBeenCalled();
  });

  it('uses the deciding epoch and filters out expired and resigned members only', async () => {
    vi.stubEnv('COMMITTEE_SNAPSHOT_NETWORK', 'preview');
    const cold1 = member(1, { hot_id: null, status: 'not_authorized' });
    const f = service(
      gateway((epoch) =>
        committeeAt(epoch, [
          { ...cold1, expiration_epoch: 5 },
          member(2, { expiration_epoch: 4 }),
          member(3, { status: 'resigned' }),
        ]),
      ),
    );
    expect(await f.s.list(id, query)).toMatchObject({
      committeeState: 'available',
      counts: { committee: { yes: 0, didNotVote: 1 } },
    });
    expect(f.read.actionVoters).not.toHaveBeenCalled();
    const [members, network, epoch] = f.parameters();
    expect([network, epoch]).toEqual(['preview', 5]);
    expect(JSON.parse(members as string)).toEqual([
      expect.objectContaining({ voter: cold1.cold_id, vote: null }),
    ]);
  });

  it('resolves a vote cast with a since-rotated hot key to its member', async () => {
    vi.stubEnv('COMMITTEE_SNAPSHOT_NETWORK', 'preview');
    const cold = key('cc_cold', 0x12, 1);
    const hotAt = (epoch: number) => key('cc_hot', 0x02, epoch);
    const read = vi.fn((route: string, q?: { epoch: number }) =>
      Promise.resolve(
        route === 'tip'
          ? envelope({ network: 'preview' })
          : envelope(
              committeeAt(q?.epoch ?? 0, [
                member(1, { cold_id: cold, hot_id: hotAt(q?.epoch ?? 0) }),
              ]),
            ),
      ),
    );
    const f = service(
      { readGatewayGovernance: read } as unknown as BlockfrostService,
      {
        committee: [
          voter('constitutional_committee', hotAt(3), 'no', 3),
          voter('constitutional_committee', hotAt(4), 'yes', 4, {
            replaced: { vote: 'abstain', epoch: 2 },
          }),
        ],
      },
    );
    const result = await f.s.list(id, query);
    expect(result).toMatchObject({
      committeeState: 'available',
      counts: { committee: { yes: 1, no: 0, didNotVote: 0 } },
    });
    expect(read).toHaveBeenCalledWith('committee', { epoch: 4 });
    const [row] = JSON.parse(f.parameters()[0] as string) as Array<{
      voter: string;
      vote: string;
      replaced: unknown;
    }>;
    expect(row).toMatchObject({
      voter: cold,
      vote: 'yes',
      replaced: { vote: 'no', epoch: 3 },
    });
  });

  it('lists the seats the tally counts on mainnet without the committee settings', async () => {
    vi.stubEnv('CARDANO_NETWORK', 'mainnet');
    vi.stubEnv('COMMITTEE_SNAPSHOT_NETWORK', '');
    vi.stubEnv('COMMITTEE_EPOCH_SEMANTICS', '');
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const cast = { ...action, ratified_epoch: 676 };
    const curia =
      'cc_hot1qwz0aw5583t56fvcg96ulqjhjk0xkwsuvs2rmp0xflhkh4g5e22ce';
    const none = { yes: 0, no: 0, abstain: 0 };
    const read = vi.fn((route: string) => {
      if (route.endsWith('/tally'))
        return Promise.resolve(
          envelope({
            open: false,
            power_epoch: 676,
            drep: { votes: none, not_voted_count: null, lovelace: null },
            spo: { votes: none, not_voted_count: null, lovelace: null },
            constitutional_committee: { ...none, yes: 1 },
          }),
        );
      if (route === 'votes')
        return Promise.resolve(
          envelope([
            {
              tx_hash: 'cd'.repeat(32),
              cert_index: 0,
              proposal_id: canonicalActionId(id),
              proposal_tx_hash: hash,
              proposal_cert_index: 0,
              voter_role: 'constitutional_committee',
              voter: curia,
              voter_has_script: true,
              vote: 'yes',
              counted: true,
              epoch: 675,
              slot: 1,
              voted_at: '2026-12-20T00:00:00Z',
              anchor_url: null,
              anchor_hash: null,
              voting_power: null,
              power_epoch: null,
            },
          ]),
        );
      return Promise.reject(new Error(`unexpected ${route}`));
    });
    const chain = {
      readGatewayGovernance: read,
      getEpochParameters: () => Promise.resolve({ protocol_major_ver: 10 }),
    } as unknown as BlockfrostService;
    const tallies = await new GatewayVotes(
      chain,
      {
        get: () => Promise.resolve(null),
        set: () => Promise.resolve(),
      } satisfies ChainCache,
      {
        byIds: () => Promise.resolve(new Map([[id, cast]])),
      } as unknown as GatewayActions,
    ).tallies([id], { includeCommitteeNonVoters: true });
    const tallied = tallies.get(id);
    const seats = tallied?.tallies.find((t) => t.body === 'committee');
    expect(seats).toMatchObject({ membersSeated: 7, seatedYes: 1 });

    const f = service(chain, {
      action: cast,
      committee: [
        voter('constitutional_committee', curia, 'yes', 675, {
          block_time: '2026-12-20T00:00:00Z',
        }),
      ],
    });
    expect(await f.s.list(id, query)).toMatchObject({
      committeeState: 'available',
      counts: {
        committee: {
          yes: seats?.seatedYes,
          no: 0,
          abstain: seats?.seatedAbstain,
          didNotVote: seats?.seatedNotVoted,
        },
      },
    });
    const members = JSON.parse(f.parameters()[0] as string) as Array<{
      voter: string;
      vote: string | null;
    }>;
    expect(members).toHaveLength(7);
    expect(members.filter((m) => m.vote === null).map((m) => m.voter)).toEqual(
      tallied?.committeeNonVoters,
    );
    expect(f.parameters()[1]).toBe('mainnet');
    expect(read.mock.calls.map(([route]) => route)).not.toContain('committee');
  });

  it('stays unavailable without the settings where no member list is kept', async () => {
    vi.stubEnv('COMMITTEE_SNAPSHOT_NETWORK', '');
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const unavailable = {
      committeeState: 'unavailable',
      counts: { committee: null },
      items: [],
    };
    vi.stubEnv('CARDANO_NETWORK', 'preview');
    expect(
      await service({} as BlockfrostService).s.list(id, query),
    ).toMatchObject(unavailable);
    // Epoch 5 is before the first elected mainnet committee.
    vi.stubEnv('CARDANO_NETWORK', 'mainnet');
    expect(
      await service({} as BlockfrostService).s.list(id, query),
    ).toMatchObject(unavailable);
  });

  it('rejects a committee for another epoch and does not infer a historical term', async () => {
    vi.stubEnv('COMMITTEE_SNAPSHOT_NETWORK', 'preview');
    const f = service(gateway((epoch) => committeeAt(epoch - 1, [member(1)])));
    expect((await f.s.list(id, query)).committeeState).toBe('unavailable');
  });
});
