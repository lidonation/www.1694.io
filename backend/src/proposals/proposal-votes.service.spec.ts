import { DRep, ScriptHash } from '@emurgo/cardano-serialization-lib-nodejs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import type { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import { ProposalVotesService } from './proposal-votes.service';
import { proposalVotesQuerySchema } from './proposal-votes.schemas';
const id = 'ab'.repeat(32) + '#0';
const action = {
  id,
  ratified_epoch: 5,
  dropped_epoch: null,
  expired_epoch: null,
  enacted_epoch: null,
};
const query = proposalVotesQuerySchema.parse({ body: 'committee' });
afterEach(() => vi.unstubAllEnvs());
describe('action vote availability', () => {
  it('unknown action is 404, never an empty page or a chain fetch', async () => {
    const chain = { getLatestEpoch: vi.fn() };
    const s = new ProposalVotesService(
      { query: vi.fn().mockResolvedValue([]) } as unknown as DataSource,
      chain as unknown as BlockfrostService,
    );
    await expect(s.list(id, query)).rejects.toMatchObject({ status: 404 });
    expect(chain.getLatestEpoch).not.toHaveBeenCalled();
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
      {} as BlockfrostService,
    );
    expect(await s.list(id, query)).toMatchObject({
      committeeState: 'unavailable',
      counts: { committee: null, dreps: { yes: 0 } },
      items: [],
    });
  });
  it('uses the deciding epoch and filters out expired and resigned members only', async () => {
    vi.stubEnv('COMMITTEE_SNAPSHOT_NETWORK', 'preview');
    const snapshot = {
      network: 'preview',
      epochNo: 5,
      source: 'internal ledger',
      complete: true,
      expectedMemberCount: 3,
      confidence: 'normal',
      thresholdNumerator: 2,
      thresholdDenominator: 3,
      members: [
        {
          coldCredential: 'cold1',
          hotCredential: null,
          voterAliases: [],
          expirationEpoch: 5,
          resigned: false,
        },
        {
          coldCredential: 'cold2',
          hotCredential: 'hot2',
          voterAliases: ['hot2'],
          expirationEpoch: 4,
          resigned: false,
        },
        {
          coldCredential: 'cold3',
          hotCredential: 'hot3',
          voterAliases: ['hot3'],
          expirationEpoch: 10,
          resigned: true,
        },
      ],
    };
    const sql = vi
      .fn()
      .mockResolvedValueOnce([action])
      .mockResolvedValueOnce([{ snapshot }])
      .mockResolvedValueOnce([{ total: 0, items: [], counts: {} }]);
    const s = new ProposalVotesService(
      { query: sql } as unknown as DataSource,
      {} as BlockfrostService,
    );
    expect(await s.list(id, query)).toMatchObject({
      committeeState: 'available',
      counts: { committee: { didNotVote: 0 } },
    });
    expect(sql.mock.calls[2][1].slice(0, 4)).toEqual([
      id,
      JSON.stringify([{ voter: 'cold1', aliases: [] }]),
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

  it('rejects incomplete membership and does not infer a historical term', async () => {
    vi.stubEnv('COMMITTEE_SNAPSHOT_NETWORK', 'preview');
    const sql = vi
      .fn()
      .mockResolvedValueOnce([action])
      .mockResolvedValueOnce([{ snapshot: { complete: false } }])
      .mockResolvedValueOnce([{ total: 0, items: [], counts: {} }]);
    const s = new ProposalVotesService(
      { query: sql } as unknown as DataSource,
      {} as BlockfrostService,
    );
    expect((await s.list(id, query)).committeeState).toBe('unavailable');
  });
});
