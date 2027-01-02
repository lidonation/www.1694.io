import {
  createTreasuryTables,
  loadSundaeReading,
  loadTreasuryLedger,
} from '../../test/treasury-ledger';
import { EntityMerges1796425500000 } from '../migrations/1796425500000-EntityMerges';
import { EntityRegistry1796400000000 } from '../migrations/1796400000000-EntityRegistry';
import { proposalEntitySource } from '../entity-registry/entity-attribution.contract';
import { ConfigService } from '@nestjs/config';
import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { of } from 'rxjs';
import { FundingGroups1796175000000 } from '../migrations/1796175000000-FundingGroups';
import { CycleProposalLists1796202000000 } from '../migrations/1796202000000-CycleProposalLists';
import { ProposalDetails1796210400000 } from '../migrations/1796210400000-ProposalDetails';
import { ProposalNoteWording1797001005680 } from '../migrations/1797001005680-ProposalNoteWording';
import { SundaeContractInstances1798375000000 } from '../migrations/1798375000000-SundaeContractInstances';
import { FundingGroupsService } from '../funding-groups/funding-groups.service';
import { CycleMandateService } from '../funding-groups/cycle-mandate.service';
import { ProposalRecordService } from './proposal-record.service';
import { ActionsProposalsService } from './actions-proposals.service';
import { ActionsProposalsController } from './actions-proposals.controller';
import { proposalDetailInputSchema } from './proposal-detail.contract';
import details from '../funding-groups/data/proposal-details-2026-11-19.json';
import lists from '../funding-groups/data/proposal-lists-2026-11-19.json';

const url = process.env.FUNDING_TEST_DATABASE_URL;
describe.skipIf(!url)(
  'proposal records: PostgreSQL migration, lookup and public HTTP (#372)',
  () => {
    const schema = `detail_${randomUUID().replaceAll('-', '')}`;
    let admin: DataSource,
      db: DataSource,
      app: INestApplication,
      records: ProposalRecordService;
    const actions = {
      getProposalById: vi.fn((id: string) =>
        Promise.resolve({
          id: `canonical:${id}`,
          actionRef: id,
          governanceType: 'treasury_withdrawals',
          tallies: [
            { body: 'drep', yes: 7 },
            { body: 'committee', yes: 5 },
          ],
        }),
      ),
    };
    const http = {
      get: vi.fn().mockReturnValue(
        of({
          data: {
            data: { id: 'legacy', body: '**source** <b>not rendered</b>' },
          },
        }),
      ),
    };
    beforeAll(async () => {
      admin = await new DataSource({ type: 'postgres', url }).initialize();
      await admin.query(`CREATE SCHEMA "${schema}"`);
      db = await new DataSource({
        type: 'postgres',
        url,
        extra: { options: `-c search_path=${schema}` },
      }).initialize();
      const r = db.createQueryRunner();
      await r.connect();
      await r.startTransaction();
      try {
        await new FundingGroups1796175000000().up(r);
        await new CycleProposalLists1796202000000().up(r);
        await new ProposalDetails1796210400000().up(r);
        await new ProposalDetails1796210400000().up(r);
        await new EntityRegistry1796400000000().up(r);
        await new EntityMerges1796425500000().up(r);
        await r.commitTransaction();
      } catch (error) {
        await r.rollbackTransaction();
        throw error;
      } finally {
        await r.release();
      }
      await createTreasuryTables(db);
      await loadTreasuryLedger(db);
      await loadSundaeReading(db, [
        {
          instanceId:
            '9e65e4ed7d6fd86fc4827d2b45da6d2c601fb920e8bfd794b8ecc619',
          projectId: 'EC-0001-25',
        },
      ]);
      const groups = new FundingGroupsService(db);
      records = new ProposalRecordService(
        db,
        groups,
        actions as never,
        new CycleMandateService(actions as never),
        new ConfigService({ CARDANO_NETWORK: 'mainnet' }),
      );
      const service = new ActionsProposalsService(
        { get: () => 'http://source' } as never,
        http as never,
        undefined,
        undefined,
        records,
      );
      const module = await Test.createTestingModule({
        controllers: [ActionsProposalsController],
        providers: [{ provide: ActionsProposalsService, useValue: service }],
      }).compile();
      app = module.createNestApplication();
      await app.init();
    });
    afterAll(async () => {
      await app?.close();
      await db?.destroy();
      if (admin?.isInitialized) {
        await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
        await admin.destroy();
      }
    });
    it('repairs previously seeded notes without altering figures, provenance or row order', async () => {
      const runner = db.createQueryRunner();
      await runner.connect();
      await runner.startTransaction();
      try {
        const select = `SELECT slug, record FROM funding_cycles WHERE group_slug='intersect' ORDER BY slug`;
        const expected = (await runner.query(select)) as {
          slug: string;
          record: Record<string, unknown>;
        }[];
        const old =
          'The link from this governance action to the contract(s) was matched by project code and title by the researcher; neither source states it as a field.';
        const corrected =
          '1694.io matched this governance action to the contract(s) using the project code and title; neither source explicitly links them.';
        expect(JSON.stringify(expected).split(corrected)).toHaveLength(184);
        for (const { slug, record } of expected) {
          await runner.query(
            `UPDATE funding_cycles SET record=$2::jsonb WHERE group_slug='intersect' AND slug=$1`,
            [slug, JSON.stringify(record).replaceAll(corrected, old)],
          );
        }
        // A matching sentence in a different field is not this migration's to rewrite.
        await runner.query(
          `UPDATE funding_cycles SET record=record || jsonb_build_object('unrelated', $1::text) WHERE group_slug='intersect' AND slug=$2`,
          [old, 'cardano-budget-2026'],
        );
        const target = expected.find(
          ({ slug }) => slug === 'cardano-budget-2026',
        );
        if (!target) throw new Error('Missing seeded 2026 Intersect cycle');
        target.record.unrelated = old;
        const before: unknown = await runner.query(select);
        const migration = new ProposalNoteWording1797001005680();
        await migration.up(runner);
        expect(await runner.query(select)).toEqual(expected);
        await migration.up(runner);
        expect(await runner.query(select)).toEqual(expected);
        await migration.down(runner);
        expect(await runner.query(select)).toEqual(before);
      } finally {
        await runner.rollbackTransaction();
        await runner.release();
      }
    });
    it('#865 adds the Sundae instance to contracts imported before it existed, and nothing else', async () => {
      const runner = db.createQueryRunner();
      await runner.connect();
      await runner.startTransaction();
      try {
        const select = `SELECT group_slug, slug, record FROM funding_cycles ORDER BY group_slug, slug`;
        const expected: unknown = await runner.query(select);
        const migration = new SundaeContractInstances1798375000000();
        await migration.down(runner);
        const before: unknown = await runner.query(select);
        expect(JSON.stringify(expected).split('"instance":')).toHaveLength(58);
        expect(JSON.stringify(before)).not.toContain('"instance":');
        await migration.up(runner);
        expect(await runner.query(select)).toEqual(expected);
        await migration.up(runner);
        expect(await runner.query(select)).toEqual(expected);
      } finally {
        await runner.rollbackTransaction();
        await runner.release();
      }
    });
    it('#865 leaves a contract from another source without a Sundae instance', async () => {
      const runner = db.createQueryRunner();
      await runner.connect();
      await runner.startTransaction();
      try {
        const migration = new SundaeContractInstances1798375000000();
        await migration.down(runner);
        await runner.query(
          `UPDATE funding_cycles SET record=jsonb_set(record,'{proposalList,rows,0,detail,contracts,0,source,url}','"https://example.org/"')
           WHERE group_slug=$1 AND slug=$2`,
          [details[0].group, details[0].cycle],
        );
        await migration.up(runner);
        const [{ contract }] = (await runner.query(
          `SELECT record #> '{proposalList,rows,0,detail,contracts,0}' AS contract FROM funding_cycles WHERE group_slug=$1 AND slug=$2`,
          [details[0].group, details[0].cycle],
        )) as { contract: object }[];
        expect(contract).not.toHaveProperty('instance');
      } finally {
        await runner.rollbackTransaction();
        await runner.release();
      }
    });
    it('every imported financial record validates without an invented stablecoin milestone count', () => {
      expect(details).toHaveLength(50);
      for (const row of details)
        expect(() => proposalDetailInputSchema.parse(row.detail)).not.toThrow();
      const stable = details.filter((r) =>
        r.detail.contracts.some((c) => c.currency !== 'ADA'),
      );
      expect(stable).toHaveLength(2);
      expect(
        stable.every((r) =>
          r.detail.contracts.every(
            (c) => !('milestones' in c) && !('parts' in c),
          ),
        ),
      ).toBe(true);
    });
    it('one GET resolves its own group/cycle and returns matched contract parts and cycle returns', async () => {
      const id = lists[0].proposalList.rows[0].id;
      const response = await request(app.getHttpServer())
        .get(`/actions-proposals/${encodeURIComponent(id)}`)
        .expect(200);
      expect(response.headers['cache-control']).toBe('public, max-age=60');
      expect(response.body.record).toMatchObject({
        id,
        entity: null,
        group: { slug: 'intersect' },
        cycle: { slug: '2025-cardano-budget' },
        distribution: {
          mode: 'ada',
          parts: { paid: 1823371, paused: 338725 },
          contracts: [
            {
              id: 'EC-0001-25',
              projectUrl:
                'https://treasury.sundae.fi/budgets/9e65e4ed7d6fd86fc4827d2b45da6d2c601fb920e8bfd794b8ecc619/project/EC-0001-25',
            },
          ],
          matched: true,
        },
        returned: {
          availability: 'not attributable',
          scope: 'cycle',
          figure: { value: 23178772, mark: 'verified' },
        },
        action: { tallies: [{ body: 'drep' }, { body: 'committee' }] },
      });
      expect(http.get).not.toHaveBeenCalled();
    });
    it('a stablecoin project of 2026 has milestones, and its contract returned nothing', async () => {
      const id = lists[1].proposalList.rows[4].id;
      expect(await records.findOne(id)).toMatchObject({
        distribution: {
          mode: 'milestones',
          availability: 'measured',
          completed: 3,
          total: 12,
        },
        returned: { availability: 'measured', value: 0, mark: 'verified' },
      });
    });
    it('has the kind of work a person confirmed, never a suggestion (#941)', async () => {
      const row = details[0];
      const kind = async () => (await records.findOne(row.id)).kindOfWork;
      const review = (reviewer: string | null) =>
        db.query(
          `INSERT INTO treasury_kinds_of_work(network,subject,ref,kind,note,reviewer,reviewed_on)
           VALUES('mainnet','proposal',$1,'research','Read.',$2,CASE WHEN $2::text IS NOT NULL THEN '2027-01-02'::date END)`,
          [row.id, reviewer],
        );
      await review(null);
      expect(await kind()).toBeNull();
      await review('A Reader');
      expect(await kind()).toBe('research');
    });
    it('keeps the kind confirmed before the proposal was linked to its action (#941)', async () => {
      const row = details[1];
      const moduleId = '69a1b2c3d4e5f60718293a4b';
      await db.query(
        `INSERT INTO treasury_kinds_of_work(network,subject,ref,kind,note,reviewer,reviewed_on)
         VALUES('mainnet','proposal',$1,'markets','Read.','A Reader','2027-01-02')`,
        [moduleId],
      );
      const read = async () => (await records.findOne(row.id)).kindOfWork;
      expect(await read()).toBeNull();
      const upstream = { moduleId, ekklesiaId: null, withdrawn: false };
      await db.query(
        `UPDATE funding_cycles SET record=jsonb_set(record,'{proposalList,rows}',
           (SELECT jsonb_agg(CASE WHEN r->>'id'=$1 THEN r||jsonb_build_object('upstream',$2::jsonb) ELSE r END ORDER BY n)
            FROM jsonb_array_elements(record->'proposalList'->'rows') WITH ORDINALITY AS x(r,n)))
         WHERE record->'proposalList'->'rows' @> jsonb_build_array(jsonb_build_object('id',$1::text))`,
        [row.id, JSON.stringify(upstream)],
      );
      expect(await read()).toBe('markets');
    });
    it('a legacy alias selects the same record; quotes and unknown IDs cannot select another row', async () => {
      const row = details[0];
      await db.query(
        `UPDATE funding_cycles SET record=jsonb_set(record,'{proposalList,rows,0,detail,legacyIds}','["legacy-document"]'::jsonb) WHERE group_slug=$1 AND slug=$2`,
        [row.group, row.cycle],
      );
      expect((await records.findOne('legacy-document'))?.id).toBe(row.id);
      expect(await records.findOne("' OR true --")).toBeNull();
      expect(await records.findOne('missing')).toBeNull();
      const answer = await request(app.getHttpServer())
        .get('/actions-proposals/legacy-document')
        .expect(200);
      expect(answer.body.data.body).toBe('**source** <b>not rendered</b>');
      expect(answer.body.record.offchainText.format).toBe('source');
    });
    it('#500 returns only its explicit, source-qualified proposal tie, including through an alias', async () => {
      const row = details[0];
      const source = proposalEntitySource(row.group, row.cycle);
      await db.query(
        `UPDATE funding_cycles SET record=jsonb_set(record,'{proposalList,rows,0,detail,legacyIds}','["legacy-document"]'::jsonb) WHERE group_slug=$1 AND slug=$2`,
        [row.group, row.cycle],
      );
      const tie = async (
        entity: string,
        network: string,
        proposalSource: string,
      ) => {
        await db.query(
          `INSERT INTO entity_proposals(entity_id,network,proposal_source,proposal_id,basis,recorded_on,evidence)
          VALUES($1,$2,$3,$4,'lido_nation','2026-12-04','Reviewed fixture')`,
          [entity, network, proposalSource, row.id],
        );
      };
      try {
        await tie('ent_intersect', 'preview', source);
        await tie('ent_intersect', 'mainnet', 'different-source');
        expect((await records.findOne(row.id))?.entity).toBeNull();
        await tie('ent_amaru', 'mainnet', source);
        const expected = {
          slug: 'amaru',
          name: 'Amaru',
          status: 'unclaimed',
          logo: expect.objectContaining({ permission: expect.any(String) }),
          tie: { basis: 'lido_nation', recordedOn: '2026-12-04' },
        };
        expect((await records.findOne('legacy-document'))?.entity).toEqual(
          expected,
        );
        const response = await request(app.getHttpServer())
          .get(`/actions-proposals/records/${encodeURIComponent(row.id)}`)
          .expect(200);
        expect(response.body.record.entity).toEqual(expected);
        // The named entity's own claim projection updates its status, never the tie.
        await db.query(
          "UPDATE entities SET approved_claim_count=1 WHERE id='ent_amaru'",
        );
        expect((await records.findOne(row.id))?.entity).toEqual({
          ...expected,
          status: 'claimed',
        });
        await tie('ent_intersect', 'mainnet', source);
        expect((await records.findOne(row.id))?.entity).toBeNull();
      } finally {
        await db.query('DELETE FROM entity_proposals WHERE proposal_id=$1', [
          row.id,
        ]);
        await db.query(
          "UPDATE entities SET approved_claim_count=0 WHERE id='ent_amaru'",
        );
      }
    });
    it('migration replays without duplication and rollback preserves pre-existing list IDs and rows', async () => {
      const before = await db.query(
        `SELECT record->'proposalList'->'rows' AS rows FROM funding_cycles WHERE group_slug=$1 AND slug=$2`,
        [details[0].group, details[0].cycle],
      );
      expect(before[0].rows).toHaveLength(39);
      const r = db.createQueryRunner();
      await r.connect();
      await r.startTransaction();
      try {
        await new ProposalDetails1796210400000().down(r);
        const [after] = await r.query(
          `SELECT record->'proposalList'->'rows' AS rows FROM funding_cycles WHERE group_slug=$1 AND slug=$2`,
          [details[0].group, details[0].cycle],
        );
        expect(after.rows.map((row: { id: string }) => row.id)).toEqual(
          lists[0].proposalList.rows.map((row) => row.id),
        );
        expect(after.rows.every((row: object) => !('detail' in row))).toBe(
          true,
        );
      } finally {
        await r.rollbackTransaction();
        await r.release();
      }
    });
  },
);
