import { EntityWorkRequests1798610400000 } from '../migrations/1798610400000-EntityWorkRequests';
import 'reflect-metadata';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import {
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { randomUUID } from 'node:crypto';
import type {
  GatewayAction,
  GatewayActions,
} from '../governance/gateway-actions';
import { canonicalActionId } from '../proposals/proposal-votes.service';
import { FundingGroups1796175000000 } from '../migrations/1796175000000-FundingGroups';
import { EntityRegistry1796400000000 } from '../migrations/1796400000000-EntityRegistry';
import { EntityMerges1796425500000 } from '../migrations/1796425500000-EntityMerges';
import { EntityProfileProvenance1796412000000 } from '../migrations/1796412000000-EntityProfileProvenance';
import { EntityReviewAudit1796421000000 } from '../migrations/1796421000000-EntityReviewAudit';
import { EntityClaims1796422000000 } from '../migrations/1796422000000-EntityClaims';
import { EntityRecordTemplates1796424200000 } from '../migrations/1796424200000-EntityRecordTemplates';
import { EntityWalletLinks1796424000000 } from '../migrations/1796424000000-EntityWalletLinks';
import { EntityDisputes1796422000000 } from '../migrations/1796422000000-EntityDisputes';
import { EntityMessages1796424300000 } from '../migrations/1796424300000-EntityMessages';
import { EntityClaimEnded1796424600000 } from '../migrations/1796424600000-EntityClaimEnded';
import { EntityActionTies1796424700000 } from '../migrations/1796424700000-EntityActionTies';
import { EntityDetails1796423000000 } from '../migrations/1796423000000-EntityDetails';
import { EntityReviewQueues1796424400000 } from '../migrations/1796424400000-EntityReviewQueues';
import { EntityWalletLinkTransactions1796424500000 } from '../migrations/1796424500000-EntityWalletLinkTransactions';
import { EntityTieRoles1797001008000 } from '../migrations/1797001008000-EntityTieRoles';
import { EntityDRepLinks1798200838000 } from '../migrations/1798200838000-EntityDRepLinks';
import { EntityWorkRecords1798452000000 } from '../migrations/1798452000000-EntityWorkRecords';
import type { PendingActionTie } from './action-ties.contract';
import { ActionTiesService } from './action-ties.service';
import { EntityLookupService } from './entity-lookup.service';
import { EntityMergeService } from './entity-merge.service';
import { EntityReviewWriter } from './entity-review.writer';
import type { Reviewer } from './entity-review.contract';

const url = process.env.QUOTA_TEST_DB_URL;
const manager = 'stake_test1manager';
const reviewer: Reviewer = {
  stakeKey: 'stake_test1reviewer',
  network: 'preview',
};
const returnAddress = 'stake_test1return';
const known = `${'a'.repeat(64)}#0`;
const tied = `${'b'.repeat(64)}#0`;
const sharing = `${'c'.repeat(64)}#1`;
const unknown = `${'f'.repeat(64)}#0`;

const gatewayAction = (ref: string, overrides: Partial<GatewayAction> = {}) => {
  const [hash, index] = ref.split('#');
  return {
    id: `gov_action_${hash[0]}`,
    tx_hash: hash,
    cert_index: Number(index),
    governance_type: 'treasury_withdrawals',
    status: null,
    deposit: '100000000000',
    return_address: returnAddress,
    submitted_epoch: 590,
    submitted_at: '2026-11-02T00:00:00Z',
    expiration: 596,
    ratified_epoch: null,
    enacted_epoch: null,
    dropped_epoch: null,
    expired_epoch: null,
    anchor_url: `https://example.invalid/${hash[0]}`,
    anchor_hash: hash,
    ...overrides,
  } as GatewayAction;
};

describe.skipIf(!url)(
  'action ties and the reviewer look-up read actions from the gateway',
  () => {
    const schema = `action_ties_${randomUUID().replaceAll('-', '')}`;
    let admin: DataSource, db: DataSource;
    let ties: ActionTiesService,
      lookup: EntityLookupService,
      merge: EntityMergeService;
    let onChain: GatewayAction[] = [];
    let down = false;
    const unavailable = () =>
      Promise.reject(
        new ServiceUnavailableException(
          'Governance actions are unavailable (test).',
        ),
      );
    const fake = {
      byIds: vi.fn((refs: readonly string[]) =>
        down
          ? unavailable()
          : Promise.resolve(
              new Map(
                onChain
                  .map((a) => [`${a.tx_hash}#${a.cert_index}`, a] as const)
                  .filter(([ref]) => refs.includes(ref)),
              ),
            ),
      ),
      returnAddressCount: vi.fn((address: string) =>
        down
          ? unavailable()
          : Promise.resolve(
              onChain.filter((a) => a.return_address === address).length,
            ),
      ),
      listActions: vi.fn(() =>
        down
          ? unavailable()
          : Promise.resolve({
              actions: onChain,
              updatedAt: '2026-12-02T00:00:00Z',
              epoch: 600,
            }),
      ),
      findWithPoint: vi.fn(() =>
        down ? unavailable() : Promise.resolve(null),
      ),
      anchor: vi.fn((a: GatewayAction) =>
        Promise.resolve({
          state: 'match' as const,
          document: {
            body: { title: ` Action ${a.tx_hash[0]} ` },
            authors: [{ name: 'Ada' }, { name: 'Grace' }],
          },
        }),
      ),
    };
    const gateway = fake as unknown as GatewayActions;
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});
    const messages = () =>
      db.query<{ key: string; v: Record<string, string> }[]>(
        'SELECT template_key AS key,template_values AS v FROM entity_messages',
      );
    const link = async (ref: string) => {
      const attempt = randomUUID();
      await db.query(
        `INSERT INTO entity_wallet_link_attempts(id,entity_id,network,action_ref,stake_address,issued_to,issued_at,expires_at,state,decided_at)
        VALUES($1,'ent_kijani','preview',$2,$3,$4,now(),now()+interval '10 minutes','proved',now())`,
        [attempt, ref, returnAddress, manager],
      );
      await db.query(
        `INSERT INTO entity_wallet_links(id,entity_id,network,action_ref,stake_address,address_kind,state,method,proved_at,attempt_id)
        VALUES($1,'ent_kijani','preview',$2,$3,'key','linked','signed_message',now(),$4)`,
        [randomUUID(), ref, returnAddress, attempt],
      );
    };
    const submit = (actionId: string) =>
      ties.submit('kijani', manager, {
        actionId,
        statement: 'We proposed this action.',
      }) as Promise<PendingActionTie>;

    beforeAll(async () => {
      admin = await new DataSource({ type: 'postgres', url }).initialize();
      await admin.query(`CREATE SCHEMA ${schema}`);
      db = await new DataSource({
        type: 'postgres',
        url,
        extra: { options: `-c search_path=${schema}`, max: 4 },
      }).initialize();
      const r = db.createQueryRunner();
      await r.connect();
      try {
        await new FundingGroups1796175000000().up(r);
        await r.startTransaction();
        await new EntityRegistry1796400000000().up(r);
        await new EntityMerges1796425500000().up(r);
        await r.commitTransaction();
        await new EntityProfileProvenance1796412000000().up(r);
        await new EntityReviewAudit1796421000000().up(r);
        await new EntityClaims1796422000000().up(r);
        await new EntityWalletLinks1796424000000().up(r);
        await new EntityRecordTemplates1796424200000().up(r);
        await new EntityDisputes1796422000000().up(r);
        await new EntityDetails1796423000000().up(r);
        await new EntityMessages1796424300000().up(r);
        await new EntityReviewQueues1796424400000().up(r);
        await new EntityWalletLinkTransactions1796424500000().up(r);
        await new EntityClaimEnded1796424600000().up(r);
        await new EntityActionTies1796424700000().up(r);
        await new EntityTieRoles1797001008000().up(r);
        await new EntityDRepLinks1798200838000().up(r);
        await new EntityWorkRecords1798452000000().up(r);
        await new EntityWorkRequests1798610400000().up(r);
      } finally {
        await r.release();
      }
      const config = new ConfigService({ CARDANO_NETWORK: 'preview' });
      ties = new ActionTiesService(
        db,
        config,
        new EntityReviewWriter(db),
        gateway,
        // Requests about work have their own tests, in work-requests.sql.spec.ts.
        { describe: () => Promise.resolve([]) } as never,
      );
      lookup = new EntityLookupService(db, gateway);
      merge = new EntityMergeService(db, gateway);
    }, 30000);

    beforeEach(async () => {
      down = false;
      warn.mockClear();
      onChain = [
        gatewayAction(known),
        gatewayAction(tied),
        gatewayAction(sharing, { governance_type: 'info_action' }),
      ];
      await db.query(`TRUNCATE entity_tie_requests,entity_wallet_links,entity_wallet_link_attempts,entity_claims,entity_messages,entity_claim_rate_event,entity_untied_actions CASCADE;
        DELETE FROM entity_governance_actions WHERE entity_id IN ('ent_kijani','ent_other');
        INSERT INTO entities(id,slug,kind) VALUES('ent_kijani','kijani','organisation'),('ent_other','other','organisation') ON CONFLICT DO NOTHING;
        INSERT INTO entity_slugs VALUES('kijani','ent_kijani'),('other','ent_other') ON CONFLICT DO NOTHING;
        INSERT INTO entity_details VALUES('ent_kijani','name','"Kijani Labs"','public_record','2026-12-01','fixture'),('ent_other','name','"Other"','public_record','2026-12-01','fixture') ON CONFLICT DO NOTHING;
        UPDATE entities SET approved_claim_count=1 WHERE id='ent_kijani';
        INSERT INTO entity_records(entity_id,change,author) SELECT e.id,'Entry created','Lido Nation' FROM entities e
          WHERE e.id IN ('ent_kijani','ent_other') AND NOT EXISTS (SELECT 1 FROM entity_records r WHERE r.entity_id=e.id);`);
      await db.query(
        `INSERT INTO entity_claims(id,entity_id,stake_key,code,name,role,email,published_code_url,authorised,state,email_confirmed_at,decided_at)
        VALUES($1,'ent_kijani',$2,$3,'Ada','Manager','test@example.invalid','https://example.invalid/proof',true,'approved',now(),now())`,
        [randomUUID(), manager, `1694-test-${randomUUID()}`],
      );
      await db.query(
        `INSERT INTO entity_governance_actions VALUES('ent_kijani','preview',$1,'public_record','2026-12-02','fixture'),
          ('ent_kijani','preview',$2,'public_record','2026-12-01','fixture')`,
        [tied, unknown],
      );
    });

    afterAll(async () => {
      warn.mockRestore();
      await db?.destroy();
      if (admin?.isInitialized) {
        await admin.query(`DROP SCHEMA ${schema} CASCADE`);
        await admin.destroy();
      }
    });

    it('takes a request only for an action the gateway knows, titled from its anchor', async () => {
      await expect(submit(unknown)).rejects.toBeInstanceOf(NotFoundException);
      const pending = await submit(known);
      expect(pending.action).toEqual({
        ref: known,
        id: canonicalActionId(known),
        title: ' Action a ',
      });
      expect(await ties.openForManager('kijani', manager)).toMatchObject([
        { id: pending.id, action: { ref: known, title: ' Action a ' } },
      ]);
    });

    it('answers 503 and stores nothing when the gateway cannot say whether the action exists', async () => {
      down = true;
      await expect(submit(known)).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
      expect(await db.query('SELECT 1 FROM entity_tie_requests')).toEqual([]);
    });

    it('still lists a manager’s open requests while the gateway is down, untitled', async () => {
      await submit(known);
      down = true;
      expect(await ties.openForManager('kijani', manager)).toMatchObject([
        { action: { ref: known, title: null } },
      ]);
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('Action titles unavailable'),
      );
    });

    it('gives the reviewer the action’s type, submission time, authors, return address and link in force', async () => {
      const { id } = await submit(known);
      await link(tied);
      const [item] = await ties.list(reviewer);
      expect(item).toMatchObject({
        id,
        action: {
          ref: known,
          title: ' Action a ',
          kind: 'treasury-withdrawal',
          submittedAt: '2026-11-02T00:00:00.000Z',
          authors: ['Ada', 'Grace'],
          tiedEntities: [],
        },
        chain: { returnAddress, linkInForce: true },
      });
      expect(await ties.detail(id, reviewer)).toEqual(item);
    });

    it('answers 503 for the review queue when the gateway is down: its chain facts decide the tie', async () => {
      await submit(known);
      down = true;
      await expect(ties.list(reviewer)).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
    });

    it('ties an action with its trimmed title, and refuses to tie one the gateway no longer has', async () => {
      const { id } = await submit(known);
      await ties.decide(id, { decision: 'tie' }, reviewer);
      expect(await messages()).toEqual([
        { key: 'action_tied', v: { title: 'Action a' } },
      ]);
      const other = await submit(sharing);
      onChain = onChain.filter((a) => a.tx_hash[0] !== 'c');
      await expect(
        ties.decide(other.id, { decision: 'tie' }, reviewer),
      ).rejects.toBeInstanceOf(NotFoundException);
      await ties.decide(
        other.id,
        { decision: 'refuse', reason: 'No evidence' },
        reviewer,
      );
      expect(await messages()).toContainEqual({
        key: 'tie_refused',
        v: { title: canonicalActionId(sharing), reason: 'No evidence' },
      });
    });

    it('decides and unties nothing while the gateway is down', async () => {
      const { id } = await submit(known);
      down = true;
      await expect(
        ties.decide(id, { decision: 'tie' }, reviewer),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
      await expect(
        ties.untie('ent_kijani', tied, 'Wrong entity', reviewer),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
      expect(
        await db.query(`SELECT state FROM entity_tie_requests WHERE id=$1`, [
          id,
        ]),
      ).toEqual([{ state: 'open' }]);
      expect(
        await db.query(
          `SELECT action_ref AS ref FROM entity_governance_actions WHERE entity_id='ent_kijani' ORDER BY action_ref`,
        ),
      ).toEqual([{ ref: tied }, { ref: unknown }]);
    });

    it('unties with the action’s title in the message, and drops the work links it paid for', async () => {
      await db.query(
        `INSERT INTO entity_work_items(entity_id,kind,ref,basis,recorded_on,evidence)
        VALUES('ent_kijani','leaderboard_app','kijani','public_record','2026-12-29','Own site')`,
      );
      await db.query(
        `INSERT INTO entity_work_links(entity_id,kind,ref,network,award_source,award_id,status,basis,recorded_on,evidence)
        SELECT 'ent_kijani','leaderboard_app','kijani','preview','cardano_treasury',a,'suggested','public_record','2026-12-29','Own report'
        FROM unnest($1::text[]) a`,
        [[tied, unknown]],
      );
      await ties.untie('ent_kijani', tied, 'Wrong entity', reviewer);
      expect(await db.query('SELECT award_id FROM entity_work_links')).toEqual([
        { award_id: unknown },
      ]);
      expect(await messages()).toMatchObject([
        {
          key: 'action_untied',
          v: { title: 'Action b', reason: 'Wrong entity' },
        },
      ]);
    });

    it('titles every action in the reviewer look-up and the merge comparison', async () => {
      await link(tied);
      await db.query(
        `INSERT INTO entity_untied_actions(entity_id,network,action_ref,reason) VALUES('ent_kijani','preview',$1,'Not ours')`,
        [sharing],
      );
      const detail = await lookup.read(reviewer, 'kijani');
      expect(detail.linksInForce).toMatchObject([
        // `known` and `sharing` return to the same address.
        { action: { ref: tied, title: ' Action b ' }, sharedWithActions: 2 },
      ]);
      expect(detail.actions).toEqual([
        {
          ref: tied,
          id: canonicalActionId(tied),
          title: ' Action b ',
          basis: 'public_record',
          recordedOn: '2026-12-02',
        },
        {
          ref: unknown,
          id: canonicalActionId(unknown),
          title: null,
          basis: 'public_record',
          recordedOn: '2026-12-01',
        },
      ]);
      expect(detail.untiedActions).toMatchObject([
        { ref: sharing, title: ' Action c ', reason: 'Not ours' },
      ]);
      const comparison = await merge.compare(reviewer, 'kijani', 'other');
      expect(comparison.entries[0].actions).toMatchObject([
        { ref: tied, title: ' Action b ' },
        { ref: unknown, title: null },
      ]);
      expect(comparison.entries[0].linksInForce).toMatchObject([
        { action: { ref: tied, title: ' Action b ' } },
      ]);
    });

    it('still answers the look-up while the gateway is down, with titles unknown', async () => {
      down = true;
      const detail = await lookup.read(reviewer, 'kijani');
      expect(detail.actions.map((a) => a.title)).toEqual([null, null]);
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('Action titles unavailable'),
      );
    });
  },
);
