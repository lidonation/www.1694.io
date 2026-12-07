import { DRep, ScriptHash } from '@emurgo/cardano-serialization-lib-nodejs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import type { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import { ProposalVotesService } from './proposal-votes.service';
import { proposalVotesQuerySchema } from './proposal-votes.schemas';
import { bech32 } from 'bech32';
import { COMMITTEE_VOTE_EPOCHS_SQL } from 'src/governance/committee-gateway';
const id = 'ab'.repeat(32) + '#0';
const action = {
  id,
  ratified_epoch: 5,
  dropped_epoch: null,
  expired_epoch: null,
  enacted_epoch: null,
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
afterEach(() => vi.unstubAllEnvs());
describe('action vote availability', () => {
  it('unknown action is 404, never an empty page or a chain fetch', async () => {
    const chain = { readGatewayGovernance: vi.fn() };
    const s = new ProposalVotesService(
      { query: vi.fn().mockResolvedValue([]) } as unknown as DataSource,
      chain as unknown as BlockfrostService,
    );
    await expect(s.list(id, query)).rejects.toMatchObject({ status: 404 });
    expect(chain.readGatewayGovernance).not.toHaveBeenCalled();
  });
  it('missing membership is explicitly unavailable rather than a false zero', async () => {
    vi.stubEnv('COMMITTEE_SNAPSHOT_NETWORK', 'preview');
    const sql = vi
      .fn()
      .mockResolvedValueOnce([action])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ total: 0, items: [], counts: {} }]);
    const s = new ProposalVotesService(
      { query: sql } as unknown as DataSource,
      gateway(() => {
        throw new Error('503');
      }),
    );
    expect(await s.list(id, query)).toMatchObject({
      committeeState: 'unavailable',
      counts: { committee: null, dreps: { yes: 0 } },
      items: [],
    });
  });
  it('uses the deciding epoch and filters out expired and resigned members only', async () => {
    vi.stubEnv('COMMITTEE_SNAPSHOT_NETWORK', 'preview');
    const cold1 = member(1, { hot_id: null, status: 'not_authorized' });
    const sql = vi
      .fn()
      .mockResolvedValueOnce([action])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ total: 0, items: [], counts: {} }]);
    const s = new ProposalVotesService(
      { query: sql } as unknown as DataSource,
      gateway((epoch) =>
        committeeAt(epoch, [
          { ...cold1, expiration_epoch: 5 },
          member(2, { expiration_epoch: 4 }),
          member(3, { status: 'resigned' }),
        ]),
      ),
    );
    expect(await s.list(id, query)).toMatchObject({
      committeeState: 'available',
      counts: { committee: { didNotVote: 0 } },
    });
    expect(sql.mock.calls[2][1].slice(0, 4)).toEqual([
      id,
      JSON.stringify([{ voter: cold1.cold_id, aliases: [] }]),
      'preview',
      5,
    ]);
  });
  it('decodes the script flag even when the DRep index has no matching record', async () => {
    vi.stubEnv('COMMITTEE_SNAPSHOT_NETWORK', '');
    const script = ScriptHash.from_hex('11'.repeat(28));
    const drep = DRep.new_script_hash(script);
    const voterId = drep.to_bech32(true);
    drep.free();
    script.free();
    const sql = vi
      .fn()
      .mockResolvedValueOnce([action])
      .mockResolvedValueOnce([
        { total: 1, items: [{ voterId, isScript: null }], counts: {} },
      ]);
    const s = new ProposalVotesService(
      { query: sql } as unknown as DataSource,
      {} as BlockfrostService,
    );
    expect(
      (await s.list(id, proposalVotesQuerySchema.parse({}))).items[0].isScript,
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
          : envelope({
              epoch: q?.epoch,
              no_confidence: false,
              quorum: { numerator: '2', denominator: '3' },
              proposal_id: null,
              members: [
                {
                  cold_id: cold,
                  cold_has_script: false,
                  status: 'authorized',
                  expiration_epoch: 99,
                  hot_id: hotAt(q?.epoch ?? 0),
                  hot_has_script: false,
                },
              ],
            }),
      ),
    );
    const sql = vi
      .fn()
      .mockResolvedValueOnce([action])
      .mockResolvedValueOnce([{ vote_epoch: 4 }])
      .mockResolvedValueOnce([{ total: 0, items: [], counts: {} }]);
    const s = new ProposalVotesService(
      { query: sql } as unknown as DataSource,
      { readGatewayGovernance: read } as unknown as BlockfrostService,
    );
    expect((await s.list(id, query)).committeeState).toBe('available');
    expect(sql.mock.calls[1]).toEqual([COMMITTEE_VOTE_EPOCHS_SQL, [id]]);
    const [member] = JSON.parse(
      (sql.mock.calls[2] as unknown[][])[1][1] as string,
    ) as Array<{
      voter: string;
      aliases: string[];
    }>;
    expect(member.voter).toBe(cold);
    // The vote cast in epoch 4 with the since-rotated key still resolves.
    expect(member.aliases).toEqual(
      expect.arrayContaining([hotAt(4), hotAt(5)]),
    );
  });

  it('rejects a committee for another epoch and does not infer a historical term', async () => {
    vi.stubEnv('COMMITTEE_SNAPSHOT_NETWORK', 'preview');
    const sql = vi
      .fn()
      .mockResolvedValueOnce([action])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ total: 0, items: [], counts: {} }]);
    const s = new ProposalVotesService(
      { query: sql } as unknown as DataSource,
      gateway((epoch) => committeeAt(epoch - 1, [member(1)])),
    );
    expect((await s.list(id, query)).committeeState).toBe('unavailable');
  });
});
