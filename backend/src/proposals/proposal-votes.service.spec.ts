import { DRep, ScriptHash } from '@emurgo/cardano-serialization-lib-nodejs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import type { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import type {
  GatewayAction,
  GatewayActions,
} from 'src/governance/gateway-actions';
import type { GatewayVote, GatewayVotes } from 'src/governance/gateway-votes';
import { ProposalVotesService } from './proposal-votes.service';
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
const cast = (
  role: GatewayVote['voter_role'],
  voter: string,
  vote: GatewayVote['vote'],
  epoch: number,
  overrides: Partial<GatewayVote> = {},
): GatewayVote => ({
  tx_hash: 'cd'.repeat(32),
  cert_index: 0,
  proposal_id: action.id,
  proposal_tx_hash: hash,
  proposal_cert_index: 0,
  voter_role: role,
  voter,
  voter_has_script: role === 'spo' ? null : false,
  vote,
  counted: true,
  epoch,
  slot: epoch,
  voted_at: '2026-01-01T00:00:00Z',
  anchor_url: null,
  anchor_hash: null,
  voting_power: role === 'drep' ? '100' : null,
  power_epoch: 5,
  ...overrides,
});
function service(
  chain: BlockfrostService,
  votes: GatewayVote[] = [],
  rows: unknown = { total: 0, items: [], counts: {} },
) {
  const sql = vi.fn().mockResolvedValue([rows]);
  const actions = {
    find: vi.fn((ref: string) => Promise.resolve(ref === id ? action : null)),
  };
  const read = {
    actionVotes: vi.fn((_: GatewayAction, role: string) =>
      Promise.resolve(votes.filter((v) => v.voter_role === role)),
    ),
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
afterEach(() => vi.unstubAllEnvs());
describe('action votes from the Cardano gateway', () => {
  it('unknown action is 404, never an empty page or a vote read', async () => {
    const f = service({} as BlockfrostService);
    await expect(f.s.list(`${'cd'.repeat(32)}#1`, query)).rejects.toMatchObject(
      { status: 404 },
    );
    expect(f.read.actionVotes).not.toHaveBeenCalled();
  });

  it('answers 503 when the gateway cannot read the votes', async () => {
    const f = service({} as BlockfrostService);
    f.read.actionVotes.mockRejectedValue(new Error('503'));
    await expect(f.s.list(id, query)).rejects.toMatchObject({ status: 503 });
    expect(f.sql).not.toHaveBeenCalled();
  });

  it('pages each voter by its latest vote and the vote it replaced', async () => {
    vi.stubEnv('COMMITTEE_SNAPSHOT_NETWORK', '');
    const drep = key('drep', 0x22, 3);
    const f = service({} as BlockfrostService, [
      cast('drep', drep, 'no', 4),
      cast('drep', drep, 'yes', 5, { voting_power: '7' }),
      cast('spo', 'pool1', 'abstain', 5),
    ]);
    const result = await f.s.list(id, proposalVotesQuerySchema.parse({}));
    expect(result).toMatchObject({ id: action.id });
    const [rows, members] = f.parameters() as [string, string];
    expect(JSON.parse(rows)).toEqual([
      expect.objectContaining({
        voter: drep,
        voter_hash: '03'.repeat(28),
        vote: 'yes',
        power: '7',
        power_epoch: 5,
        script: false,
        replaced: { vote: 'no', epoch: 4 },
      }),
      expect.objectContaining({
        voter: 'pool1',
        vote: 'abstain',
        replaced: null,
      }),
    ]);
    expect(JSON.parse(members)).toEqual([]);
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
      counts: { committee: null, dreps: { yes: 0 } },
      items: [],
    });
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
      counts: { committee: { didNotVote: 0 } },
    });
    const [, members, network, epoch] = f.parameters();
    expect([network, epoch]).toEqual(['preview', 5]);
    expect(JSON.parse(members as string)).toEqual([
      expect.objectContaining({ voter: cold1.cold_id, vote: null }),
    ]);
  });

  it('decodes the script flag when the gateway row carries none', async () => {
    vi.stubEnv('COMMITTEE_SNAPSHOT_NETWORK', '');
    const script = ScriptHash.from_hex('11'.repeat(28));
    const drep = DRep.new_script_hash(script);
    const voterId = drep.to_bech32(true);
    drep.free();
    script.free();
    const f = service({} as BlockfrostService, [], {
      total: 1,
      items: [{ voterId, isScript: null }],
      counts: {},
    });
    expect(
      (await f.s.list(id, proposalVotesQuerySchema.parse({}))).items[0]
        .isScript,
    ).toBe(true);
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
      [
        cast('constitutional_committee', hotAt(3), 'no', 3),
        cast('constitutional_committee', hotAt(4), 'yes', 4),
      ],
    );
    expect((await f.s.list(id, query)).committeeState).toBe('available');
    expect(read).toHaveBeenCalledWith('committee', { epoch: 4 });
    const [row] = JSON.parse(f.parameters()[1] as string) as Array<{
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

  it('rejects a committee for another epoch and does not infer a historical term', async () => {
    vi.stubEnv('COMMITTEE_SNAPSHOT_NETWORK', 'preview');
    const f = service(gateway((epoch) => committeeAt(epoch - 1, [member(1)])));
    expect((await f.s.list(id, query)).committeeState).toBe('unavailable');
  });
});
