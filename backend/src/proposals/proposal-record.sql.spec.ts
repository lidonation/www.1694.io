import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { Proposal } from '../entities/governance/proposal.entity';
import { ProposalVote } from '../entities/governance/proposal-vote.entity';
import { ProposalMetadata } from '../entities/governance/proposal-metadata.entity';
import { ProposalsService } from './proposals.service';
import { loadGovernanceTallies } from '../governance/governance-tally-source';
vi.mock('../governance/governance-tally-source', () => ({
  loadGovernanceTallies: vi.fn(),
}));
const url = process.env.FUNDING_TEST_DATABASE_URL;
describe.skipIf(!url)(
  'existing action reader: indexed identity and facts SQL (#372)',
  () => {
    const schema = `action_detail_${randomUUID().replaceAll('-', '')}`;
    const hash = 'b'.repeat(64),
      id = 'gov_action1indexed';
    let db: DataSource, admin: DataSource, service: ProposalsService;
    beforeAll(async () => {
      admin = await new DataSource({ type: 'postgres', url }).initialize();
      await admin.query(`CREATE SCHEMA "${schema}"`);
      db = await new DataSource({
        type: 'postgres',
        url,
        schema,
        entities: [Proposal, ProposalVote, ProposalMetadata],
        synchronize: true,
        extra: { options: `-c search_path=${schema}` },
      }).initialize();
      await db.query(
        `CREATE TABLE proposal_withdrawals(proposal_id text,stake_address text,amount_lovelace bigint,is_script boolean); CREATE TABLE governance_epochs(epoch_no integer, start_time timestamptz,end_time timestamptz)`,
      );
      await db.getRepository(Proposal).save({
        id,
        txHash: hash,
        certIndex: 9,
        governanceType: 'treasury_withdrawals',
        factsVersion: 1,
        withdrawalTotalLovelace: '9007199254740993',
        submissionEpoch: 10,
        ratifiedEpoch: 14,
        enactedEpoch: 15,
        depositLovelace: '100000000000',
        blockTime: new Date('2025-01-01T00:00:00Z'),
      });
      await db.getRepository(ProposalMetadata).save({
        proposalId: id,
        url: 'ipfs://anchor',
        hash: 'abc',
        version: 'v1',
        anchorCheck: 'match',
        jsonMetadata: { body: { title: 'Source title' } },
      });
      await db.query(
        `INSERT INTO proposal_withdrawals VALUES ($1,'stake_a',9007199254740992,true),($1,'stake_b',1,false)`,
        [id],
      );
      await db.query(
        `INSERT INTO governance_epochs VALUES(14,'2025-01-21','2025-01-26'),(15,'2025-01-26','2025-01-31')`,
      );
      vi.mocked(loadGovernanceTallies).mockResolvedValue(
        new Map([
          [
            id,
            {
              votingBodies: ['drep', 'committee'],
              tallies: [],
              tallyState: 'final',
            } as never,
          ],
        ]),
      );
      service = new ProposalsService(db, {} as never);
    });
    afterAll(async () => {
      await db?.destroy();
      if (admin?.isInitialized) {
        await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
        await admin.destroy();
      }
    });
    it('suggests actions by title as well as canonical ID and transaction hash', async () => {
      for (const query of ['Source title', id, hash]) {
        const matches = await service.getProposalByQuery(query);
        expect(matches.map((item) => item.id)).toContain(id);
        expect(matches.find((item) => item.id === id)?.title).toBe(
          'Source title',
        );
      }
      expect(await service.getProposalByQuery("absent' OR 1=1 --")).toEqual([]);
    });
    it('suggests only titles the API would show and treats LIKE wildcards literally', async () => {
      const spoofed = 'gov_action1spoofed';
      const valued = 'gov_action1valued';
      await db.getRepository(Proposal).save([
        {
          id: spoofed,
          txHash: 'c'.repeat(64),
          certIndex: 0,
          governanceType: 'info_action',
          factsVersion: 1,
        },
        {
          id: valued,
          txHash: 'd'.repeat(64),
          certIndex: 0,
          governanceType: 'info_action',
          factsVersion: 1,
        },
      ]);
      await db.getRepository(ProposalMetadata).save([
        {
          proposalId: spoofed,
          version: 'v1',
          anchorCheck: 'mismatch',
          jsonMetadata: { body: { title: 'Forged label' } },
        },
        {
          proposalId: valued,
          version: 'v1',
          anchorCheck: 'match',
          jsonMetadata: { body: { title: { '@value': 'Typed label' } } },
        },
      ]);
      try {
        expect(await service.getProposalByQuery('Forged')).toEqual([]);
        expect(
          (await service.getProposalByQuery('Typed label')).map((item) => [
            item.id,
            item.title,
          ]),
        ).toEqual([[valued, 'Typed label']]);
        expect(await service.getProposalByQuery('@value')).toEqual([]);
        expect(await service.getProposalByQuery('gov_action1indexe_')).toEqual(
          [],
        );
        expect(await service.getProposalByQuery('%')).toEqual([]);
      } finally {
        await db.getRepository(ProposalMetadata).delete([spoofed, valued]);
        await db.getRepository(Proposal).delete([spoofed, valued]);
      }
    });
    it('CIP-129 and transaction reference return the same canonical ID and every exact recipient', async () => {
      const action = await service.getProposalById(`${hash}#9`);
      expect(action).toEqual(await service.getProposalById(id));
      expect(action.withdrawals).toEqual([
        {
          address: 'stake_a',
          amountLovelace: '9007199254740992',
          isScript: true,
        },
        { address: 'stake_b', amountLovelace: '1', isScript: false },
      ]);
      expect(action.lifecycle.ratification).toEqual({
        epoch: 14,
        date: '2025-01-21T00:00:00.000Z',
      });
      expect(action.title).toBe('Source title');
      expect(loadGovernanceTallies).toHaveBeenLastCalledWith(
        db,
        expect.anything(),
        [id],
      );
    });
    it('a different index or invalid index never aliases another action', async () => {
      await expect(service.getProposalById(`${hash}#8`)).rejects.toMatchObject({
        status: 404,
      });
      await expect(
        service.getProposalById(`${hash}#9999999999999999999999999`),
      ).rejects.toMatchObject({ status: 404 });
    });
  },
);
