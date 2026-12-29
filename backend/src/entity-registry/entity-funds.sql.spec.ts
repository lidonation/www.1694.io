import 'reflect-metadata';
import { ServiceUnavailableException } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { DataSource } from 'typeorm';
import { randomUUID } from 'node:crypto';
import {
  createTreasuryTables,
  loadTreasuryLedger,
} from '../../test/treasury-ledger';
import agreements from '../funding-groups/data/amaru-agreements-2026-12-28.json';
import contributors from './data/amaru-contributors-2026-12-28.json';
import matches from '../treasury-matches/data/action-matches-2026-12-27.json';
import { FundingGroups1796175000000 } from '../migrations/1796175000000-FundingGroups';
import { EntityRegistry1796400000000 } from '../migrations/1796400000000-EntityRegistry';
import { EntitySuppliedFigures1796410000000 } from '../migrations/1796410000000-EntitySuppliedFigures';
import { EntityMerges1796425500000 } from '../migrations/1796425500000-EntityMerges';
import { EntityTieRoles1797001008000 } from '../migrations/1797001008000-EntityTieRoles';
import { BudgetUpstreamStorage1797001009000 } from '../migrations/1797001009000-BudgetUpstreamStorage';
import { TREASURY_RECIPIENTS_SQL } from '../analytics/analytics.sql';
import type { GatewayAction } from 'src/governance/gateway-actions';
import { actionDistribution } from '../treasury-contracts/action-distribution';
import { readTreasuryRecord } from '../treasury-contracts/treasury-record.reader';
import { EntityFundsService, readEntityFunds } from './entity-funds.service';
import { readActionEntity } from './entity-attribution.reader';

const databaseUrl =
  process.env.ENTITIES_TEST_DATABASE_URL ?? process.env.QUOTA_TEST_DB_URL;
const source = {
  name: 'Group report',
  url: 'https://example.org/report',
  readAt: '2026-11-18',
};
const ada = (value: number, availability = 'measured') => ({
  availability,
  value,
  unit: 'ADA',
  source,
  mark: availability === 'measured' ? 'verified' : 'reported',
  note: 'fixture',
});
const enacted = `${'a'.repeat(64)}#0`;
const info = `${'b'.repeat(64)}#0`;
const sharedAction = `${'d'.repeat(64)}#0`;
const unindexed = `${'c'.repeat(64)}#0`;
const administered = `${'f'.repeat(64)}#0`;
const chainAction = (
  hash: string,
  governance_type: string,
  enacted_epoch: number | null,
): GatewayAction => ({
  id: `gov_action_${hash}`,
  tx_hash: hash.repeat(64),
  cert_index: 0,
  governance_type,
  status: enacted_epoch === null ? 'voting_open' : 'enacted',
  deposit: '100000000000',
  return_address: null,
  submitted_epoch: 500,
  submitted_at: '2026-01-01T00:00:00Z',
  expiration: 700,
  ratified_epoch: enacted_epoch === null ? null : enacted_epoch - 1,
  enacted_epoch,
  dropped_epoch: null,
  expired_epoch: null,
  anchor_url: null,
  anchor_hash: null,
});
const chain = [
  chainAction('a', 'treasury_withdrawals', 510),
  chainAction('b', 'info_action', null),
  chainAction('d', 'treasury_withdrawals', 510),
  chainAction('f', 'treasury_withdrawals', 510),
];
const withdrawn: Record<string, string> = {
  [enacted]: '5000000000',
  [sharedAction]: '7000000',
  [administered]: '9000000',
};
const gateway = {
  findWithPoint: vi.fn((ref: string) => {
    const action = chain.find((a) => `${a.tx_hash}#0` === ref);
    return Promise.resolve(
      action
        ? { action, updatedAt: '2026-12-03T10:00:00.000Z', epoch: 600 }
        : null,
    );
  }),
  snapshot: vi.fn(() =>
    Promise.resolve({
      actions: chain,
      byRef: new Map(chain.map((a) => [`${a.tx_hash}#0`, a])),
      updatedAt: '2026-12-03T10:00:00.000Z',
      epoch: 600,
    }),
  ),
  byIds: vi.fn((refs: readonly string[]) =>
    Promise.resolve(
      new Map(
        chain
          .map((a) => [`${a.tx_hash}#0`, a] as const)
          .filter(([ref]) => refs.includes(ref)),
      ),
    ),
  ),
  anchor: vi.fn(() => Promise.resolve({ state: null, document: null })),
  withdrawals: vi.fn((a: GatewayAction) =>
    Promise.resolve([
      {
        address: 'stake1uxfixture',
        amountLovelace: withdrawn[`${a.tx_hash}#0`],
        isScript: false,
      },
    ]),
  ),
  epochBounds: vi.fn(() => Promise.resolve(new Map())),
};

const row = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  kind: 'proposal',
  title: id,
  vendor: null,
  requested: ada(1),
  awarded: ada(100),
  paid: ada(40),
  reachedSteps: ['submitted'],
  statusEvidence: { mark: 'm', note: 'n' },
  action: null,
  recipientAddress: null,
  distributionTransaction: null,
  filters: {},
  poll: null,
  updatedAt: null,
  ...over,
});

describe.skipIf(!databaseUrl)('entity funds PostgreSQL', () => {
  let db: DataSource, admin: DataSource;
  const schema = `entity_funds_${randomUUID().replaceAll('-', '')}`;
  const migration = new EntitySuppliedFigures1796410000000();
  const read = (ids: string[], network: 'mainnet' | 'preview' = 'mainnet') =>
    readEntityFunds(db, gateway as never, ids, network, 600);
  const entity = async (id: string) => {
    const r = db.createQueryRunner();
    await r.connect();
    await r.startTransaction();
    const slug = id.slice(4).replaceAll('_', '-');
    await r.query(
      `INSERT INTO entities(id,slug,kind) VALUES($1,$2,'company')`,
      [id, slug],
    );
    await r.query(`INSERT INTO entity_slugs(slug,entity_id) VALUES($1,$2)`, [
      slug,
      id,
    ]);
    await r.commitTransaction();
    await r.release();
  };
  const tieProposal = (
    id: string,
    group: string,
    proposalId: string,
    network = 'mainnet',
  ) =>
    db.query(
      `INSERT INTO entity_proposals(entity_id,network,proposal_source,proposal_id,basis,recorded_on,evidence)
      VALUES($1,$2,$3,$4,'public_record','2026-11-19','fixture')`,
      [id, network, group, proposalId],
    );
  const tieAction = (
    id: string,
    ref: string,
    role: 'recipient' | 'administrator' = 'recipient',
  ) =>
    db.query(
      `INSERT INTO entity_governance_actions(entity_id,network,action_ref,basis,recorded_on,evidence,role)
      VALUES($1,'mainnet',$2,'public_record','2026-11-19','fixture',$3)`,
      [id, ref, role],
    );
  const supply = (id: string, figure: string, amount: string, on: string) =>
    db.query(
      `INSERT INTO entity_figures(entity_id,figure,amount_lovelace,recorded_on,evidence) VALUES($1,$2,$3,$4,'fixture')`,
      [id, figure, amount, on],
    );

  const group = async (group: string) => {
    await db.query(
      `INSERT INTO funding_groups(slug,position,record) VALUES($1,$2,'{}')`,
      [group, 100 + groups.size],
    );
    await db.query(
      `INSERT INTO funding_cycles(group_slug,slug,position,start_date,end_date,record)
      VALUES($2,'c1',0,'2026-01-01','2026-12-31',$1::jsonb)`,
      [
        {
          proposalList: {
            readAt: '2026-11-18',
            submittedNotImported: { availability: 'not imported', reason: 'r' },
            rows: [
              row('p-chain'),
              row('p-report', {
                awarded: ada(50, 'reported'),
                paid: ada(5, 'reported'),
              }),
              row('p-unpublished', {
                awarded: { availability: 'not published', reason: 'r' },
              }),
              row('p-new', {
                detail: {
                  legacyIds: ['p-old'],
                  completed: false,
                  administrator: null,
                  contracts: [],
                  noMatchedContract: {
                    availability: 'not imported',
                    reason: 'r',
                  },
                  returned: { ...ada(0), scanned: 'all' },
                  sources: [source],
                },
              }),
              row('p-voted', {
                action: {
                  id: info,
                  type: 'info',
                  status: 'ratified',
                  drepYesShare: null,
                  source,
                },
              }),
              row('p-carried', {
                action: {
                  id: enacted,
                  type: 'treasury',
                  status: 'enacted',
                  drepYesShare: null,
                  source,
                },
              }),
            ],
          },
        },
        group,
      ],
    );
    return group;
  };
  const groups = new Map<string, Promise<string>>();
  const groupOf = (key: string) => {
    const slug = `g-${key.replace(/^ent_/, '').replaceAll('_', '-')}`;
    if (!groups.has(slug)) groups.set(slug, group(slug));
    return groups.get(slug);
  };

  beforeAll(async () => {
    admin = await new DataSource({
      type: 'postgres',
      url: databaseUrl,
    }).initialize();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    db = await new DataSource({
      type: 'postgres',
      url: databaseUrl,
      extra: { options: `-c search_path=${schema}` },
    }).initialize();
    const r = db.createQueryRunner();
    await r.connect();
    await r.startTransaction();
    await new FundingGroups1796175000000().up(r);
    await new EntityRegistry1796400000000().up(r);
    await migration.up(r);
    await new EntityMerges1796425500000().up(r);
    await new EntityTieRoles1797001008000().up(r);
    await new BudgetUpstreamStorage1797001009000().up(r);
    await r.commitTransaction();
    await r.release();
    await createTreasuryTables(db);
    await loadTreasuryLedger(db);
  });
  afterAll(async () => {
    await db?.destroy();
    if (admin?.isInitialized) {
      await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
      await admin.destroy();
    }
  });

  it('an organisation that is also a group returns its group page, not figures', async () => {
    expect((await read(['ent_intersect'])).get('ent_intersect')).toEqual({
      kind: 'on group page',
      groups: ['intersect'],
    });
  });

  it('totals the tied proposals, found by id or legacy id, ignoring another network', async () => {
    await entity('ent_mix');
    await tieProposal('ent_mix', await groupOf('ent_mix'), 'p-chain');
    await tieProposal('ent_mix', await groupOf('ent_mix'), 'p-report');
    await tieProposal('ent_mix', await groupOf('ent_mix'), 'p-old');
    await tieProposal(
      'ent_mix',
      await groupOf('ent_mix'),
      'p-unpublished',
      'preview',
    );
    expect((await read(['ent_mix', 'ent_unknown'])).get('ent_mix')).toEqual({
      kind: 'figures',
      awards: {
        totals: [{ ticker: 'ADA', amount: '250' }],
        // The legacy ID leads to the row that replaced it, and its page.
        items: [
          ['p-chain', '100'],
          ['p-new', '100'],
          ['p-report', '50'],
        ].map(([id, amount]) => ({
          kind: 'proposal',
          id,
          title: id,
          amount: { ticker: 'ADA', amount },
        })),
      },
      awarded: {
        kind: 'amount',
        amount: '250000000',
        source: { kind: 'reported', reports: [source], readAt: '2026-11-18' },
      },
      distributed: {
        kind: 'amount',
        amount: '85000000',
        source: { kind: 'reported', reports: [source], readAt: '2026-11-18' },
      },
      returned: { kind: 'not published' },
    });
  });

  it('an unknown entity id is absent', async () => {
    expect((await read(['ent_unknown'])).has('ent_unknown')).toBe(false);
  });

  it('one unpublished or unmatched proposal hides the total', async () => {
    await entity('ent_gap');
    await tieProposal('ent_gap', await groupOf('ent_gap'), 'p-chain');
    await tieProposal('ent_gap', await groupOf('ent_gap'), 'p-unpublished');
    await entity('ent_lost');
    await tieProposal('ent_lost', await groupOf('ent_lost'), 'p-chain');
    await tieProposal(
      'ent_lost',
      await groupOf('ent_lost'),
      'no-such-proposal',
    );
    const funds = await read(['ent_gap', 'ent_lost']);
    expect(funds.get('ent_gap')).toMatchObject({
      awarded: { kind: 'not published' },
      distributed: { kind: 'amount', amount: '80000000' },
    });
    expect(funds.get('ent_lost')).toMatchObject({
      awarded: { kind: 'not published' },
      distributed: { kind: 'not published' },
    });
  });

  const submitUpstream = async (group: string, id: string) => {
    await db.query(
      `INSERT INTO budget_upstream_source(group_slug,cycle_slug,module_vote_slug) VALUES($1,'c1','c1')
      ON CONFLICT DO NOTHING`,
      [group],
    );
    await db.query(
      `INSERT INTO budget_upstream_proposal(group_slug,cycle_slug,module_proposal_id,payload,read_at)
      VALUES($1,'c1',$2,'{}',now())`,
      [group, id],
    );
  };

  it('a budget proposal that was only submitted off-chain adds nothing to the totals', async () => {
    await entity('ent_asked');
    await tieProposal('ent_asked', await groupOf('ent_asked'), 'p-chain');
    await submitUpstream(
      await groupOf('ent_asked'),
      '69fbc8dd85ddd26899aaf207',
    );
    await tieProposal(
      'ent_asked',
      await groupOf('ent_asked'),
      '69fbc8dd85ddd26899aaf207',
    );
    await entity('ent_chain_only');
    await tieProposal(
      'ent_chain_only',
      await groupOf('ent_chain_only'),
      'p-chain',
    );
    const funds = await read(['ent_asked', 'ent_chain_only']);
    expect(funds.get('ent_asked')).toEqual(funds.get('ent_chain_only'));
  });

  it('a synced-format tie nobody submitted stays unknown instead of being skipped', async () => {
    await entity('ent_typo');
    await tieProposal('ent_typo', await groupOf('ent_typo'), 'p-chain');
    await tieProposal(
      'ent_typo',
      await groupOf('ent_typo'),
      '69fbc8dd85ddd26899aaf999',
    );
    await entity('ent_typo_chain');
    await tieProposal(
      'ent_typo_chain',
      await groupOf('ent_typo_chain'),
      'p-chain',
    );
    const funds = await read(['ent_typo', 'ent_typo_chain']);
    expect(funds.get('ent_typo')).not.toEqual(funds.get('ent_typo_chain'));
  });

  it('a verified zero return reads as the chain’s zero', async () => {
    await entity('ent_zero');
    await tieProposal('ent_zero', await groupOf('ent_zero'), 'p-new');
    expect((await read(['ent_zero'])).get('ent_zero')).toMatchObject({
      returned: {
        kind: 'zero',
        amount: '0',
        source: { kind: 'on chain', readAt: '2026-11-18' },
      },
    });
  });

  it('reads a tied treasury action on chain, skips a non-treasury action and counts a carried proposal once', async () => {
    await entity('ent_action');
    await tieAction('ent_action', enacted);
    await tieAction('ent_action', info);
    await tieProposal('ent_action', await groupOf('ent_action'), 'p-carried');
    expect((await read(['ent_action'])).get('ent_action')).toEqual({
      kind: 'figures',
      awards: {
        totals: [{ ticker: 'ADA', amount: '5000' }],
        items: [
          {
            kind: 'action',
            id: enacted,
            title: null,
            amount: { ticker: 'ADA', amount: '5000' },
          },
        ],
      },
      awarded: {
        kind: 'amount',
        amount: '5000000000',
        source: { kind: 'on chain', readAt: '2026-12-03' },
      },
      distributed: { kind: 'not published' },
      returned: { kind: 'not published' },
    });
    await entity('ent_pending');
    await tieAction('ent_pending', unindexed);
    expect((await read(['ent_pending'])).get('ent_pending')).toMatchObject({
      awarded: { kind: 'not published' },
    });
  });

  it('an action or proposal tied to two entities cannot be split between them', async () => {
    await entity('ent_first');
    await entity('ent_second');
    for (const id of ['ent_first', 'ent_second']) {
      await tieAction(id, sharedAction);
      await tieProposal(id, await groupOf('shared'), 'p-report');
    }
    await entity('ent_solo');
    await tieProposal('ent_solo', await groupOf('ent_solo'), 'p-report');
    const shared = {
      kind: 'not attributable',
      reason: 'shared-between-entities',
    };
    const funds = await read(['ent_first', 'ent_solo']);
    expect(funds.get('ent_first')).toEqual({
      kind: 'figures',
      awards: {
        totals: [],
        missing: ['shared'],
        items: [
          { kind: 'action', id: sharedAction, title: null },
          { kind: 'proposal', id: 'p-report', title: 'p-report' },
        ].map((item) => ({ ...item, ticker: 'ADA', notCounted: 'shared' })),
      },
      awarded: shared,
      distributed: shared,
      returned: shared,
    });
    expect(funds.get('ent_solo')).toMatchObject({
      awarded: { kind: 'amount', amount: '50000000' },
    });
  });

  it('an administrator tie neither counts for its holder nor makes the action shared', async () => {
    await entity('ent_vendor');
    await entity('ent_runner');
    await tieAction('ent_vendor', administered);
    await tieAction('ent_runner', administered, 'administrator');
    const funds = await read(['ent_vendor', 'ent_runner']);
    const vendor = funds.get('ent_vendor');
    expect(vendor).toMatchObject({
      awarded: { kind: 'amount', amount: '9000000' },
    });
    expect(vendor).not.toHaveProperty('awarded.excludesShared');
    expect(funds.get('ent_runner')).toMatchObject({
      awarded: { kind: 'not published' },
    });
    // The action page names the one recipient, not the administrator beside it.
    await db.query(
      `INSERT INTO entity_details(entity_id,field,value,source,recorded_on,evidence)
      VALUES('ent_vendor','name','"Vendor"','public_record','2026-11-19','fixture')`,
    );
    expect(await readActionEntity(db, 'mainnet', administered)).toMatchObject({
      slug: 'vendor',
      name: 'Vendor',
    });
  });

  it('takes what a tied withdrawal paid from the chain, not from its stored proposal (#870)', async () => {
    const { actionId } = matches.find((m) => m.projectId === 'EC-0014-25');
    const [tx_hash, index] = actionId.split('#');
    const action = {
      ...chainAction('1', 'treasury_withdrawals', 510),
      tx_hash,
      cert_index: Number(index),
    };
    gateway.findWithPoint.mockResolvedValueOnce({
      action,
      updatedAt: '2026-12-03T10:00:00.000Z',
      epoch: 600,
    });
    gateway.byIds.mockResolvedValueOnce(
      new Map([[actionId as `${string}#0`, action]]),
    );
    gateway.withdrawals.mockResolvedValueOnce([
      { address: 'stake1', amountLovelace: '578571000000', isScript: true },
    ]);
    await entity('ent_live');
    await tieAction('ent_live', actionId);
    expect((await read(['ent_live'])).get('ent_live')).toMatchObject({
      distributed: {
        kind: 'amount',
        amount: '578571000000',
        source: { kind: 'on chain' },
      },
      returned: { kind: 'not attributable', reason: 'return-shared-by-cycle' },
    });
  });

  describe('live vendor projects (#872)', () => {
    /** Ties each action behind these projects, or whole contracts, to one entity. */
    const enact = (refs: string[]) => {
      const actions = new Map(
        refs.map((ref) => {
          const [tx_hash, index] = ref.split('#');
          return [
            ref,
            {
              ...chainAction('1', 'treasury_withdrawals', 510),
              tx_hash,
              cert_index: Number(index),
            },
          ];
        }),
      );
      gateway.byIds.mockResolvedValueOnce(actions as never);
      for (let i = 0; i < refs.length; i++) {
        gateway.findWithPoint.mockImplementationOnce((asked: string) =>
          Promise.resolve({
            action: actions.get(asked),
            updatedAt: '2026-12-03T10:00:00.000Z',
            epoch: 600,
          }),
        );
        gateway.withdrawals.mockResolvedValueOnce([
          { address: 'stake1', amountLovelace: '1000000', isScript: true },
        ]);
      }
    };
    const actionsOf = (...projectIds: string[]) =>
      matches
        .filter((m) => projectIds.includes(m.projectId))
        .map((m) => m.actionId)
        .sort();
    const paidOnProposalPage = async (projectId: string) => {
      const [ref] = actionsOf(projectId);
      const { contracts } = actionDistribution(
        await readTreasuryRecord(db, [ref]),
        ref,
        { awarded: null, enacted: true },
      );
      return contracts.find((c) => c.id === projectId);
    };

    it('shows ada and USDCx as two amounts, the same as on the proposal pages', async () => {
      const refs = actionsOf('EC-0009-25', 'CTW-26-0022');
      await entity('ent_two_assets');
      for (const ref of refs) await tieAction('ent_two_assets', ref);
      enact(refs);
      const funds = (await read(['ent_two_assets'])).get('ent_two_assets');
      const inAda = await paidOnProposalPage('EC-0009-25');
      const inTokens = await paidOnProposalPage('CTW-26-0022');
      expect(funds).toMatchObject({
        distributed: {
          kind: 'amount',
          amount: String(inAda.parts.paid * 1_000_000),
          tokens: [{ ticker: 'USDCx', amount: '3092813.13' }],
        },
      });
      const paid = inTokens.milestones.filter(
        (m) => m.state === 'paid' && m.asset === 'USDCx',
      );
      expect(
        paid.reduce((sum, m) => sum + Number(m.amount), 0).toFixed(2),
      ).toBe('3092813.13');
    });

    it('counts a project once when all of its actions are the entity’s, and labels it for two entities', async () => {
      const id = 'EC-0011-25 EC-0005-25';
      const refs = actionsOf(id);
      expect(refs).toHaveLength(2);
      const paid = (await paidOnProposalPage(id)).parts.paid;
      await entity('ent_both_actions');
      for (const ref of refs) await tieAction('ent_both_actions', ref);
      enact(refs);
      expect(
        (await read(['ent_both_actions'])).get('ent_both_actions'),
      ).toMatchObject({
        distributed: {
          kind: 'amount',
          amount: String(paid * 1_000_000),
          countedOnce: 1,
        },
      });

      await db.query(
        `DELETE FROM entity_governance_actions WHERE entity_id='ent_both_actions'`,
      );
      await entity('ent_half_one');
      await entity('ent_half_two');
      await tieAction('ent_half_one', refs[0]);
      await tieAction('ent_half_two', refs[1]);
      enact(refs);
      const halves = await read(['ent_half_one', 'ent_half_two']);
      for (const half of ['ent_half_one', 'ent_half_two'])
        expect(halves.get(half)).toMatchObject({
          distributed: { kind: 'not attributable', reason: 'shared-project' },
          sharedProjects: [
            { id, paid: [{ ticker: 'ADA', amount: String(paid) }] },
          ],
        });
    });

    it('shows the whole contract of an entity that has one of its own', async () => {
      const dingo = 'd161c89f1123fac8043df44aeec0ca36b2a76e84df47592fe92980ac';
      const { actionId } = matches.find((m) => m.instanceId === dingo);
      await entity('ent_own_contract');
      await tieAction('ent_own_contract', actionId);
      enact([actionId]);
      expect(
        (await read(['ent_own_contract'])).get('ent_own_contract'),
      ).toMatchObject({
        distributed: { kind: 'not published' },
        contracts: [
          {
            instanceId: dingo,
            budgetUrl: null,
            assets: [
              { ticker: 'ADA', received: '6900000000000' },
              { ticker: 'USDCx', paid: '695833333335' },
            ],
          },
        ],
      });
    });
  });

  it('reads the chain once for the tied proposals of every entity', async () => {
    for (const id of ['ent_batch_one', 'ent_batch_two']) {
      await entity(id);
      await tieProposal(id, await groupOf(id), 'p-carried');
    }
    const query = vi.spyOn(db, 'query');
    try {
      const funds = await read(['ent_batch_one', 'ent_batch_two']);
      expect(funds.size).toBe(2);
      expect(
        query.mock.calls.filter(([sql]) =>
          sql.includes('treasury_action_matches'),
        ),
      ).toHaveLength(1);
    } finally {
      query.mockRestore();
    }
  });

  it('treasury recipients read only recipient ties', async () => {
    await entity('ent_paid');
    await entity('ent_admin_only');
    const paid = `${'e'.repeat(64)}#0`;
    await tieAction('ent_paid', paid);
    await tieAction('ent_admin_only', paid, 'administrator');
    const rows = await db.query<{ action: string; slug: string }[]>(
      TREASURY_RECIPIENTS_SQL,
      ['mainnet'],
    );
    expect(rows.filter((r) => r.action === paid)).toEqual([
      { action: paid, slug: 'paid', name: 'paid' },
    ]);
    // The catalogue's Intersect ties are administrator ties except where Intersect is the vendor.
    const intersect = rows.filter((r) => r.slug === 'intersect');
    expect(intersect.map((r) => r.action.slice(-3)).sort()).toEqual(
      ['#11', '#21', '#35', 'f#3', 'f#4'].sort(),
    );
  });

  it('a non-treasury action never hides a total, and its record is never read', async () => {
    await entity('ent_info');
    await tieAction('ent_info', info);
    await tieProposal('ent_info', await groupOf('ent_info'), 'p-chain');
    gateway.anchor.mockClear();
    gateway.withdrawals.mockClear();
    expect((await read(['ent_info'])).get('ent_info')).toMatchObject({
      awarded: { kind: 'amount', amount: '100000000' },
    });
    expect(gateway.anchor).not.toHaveBeenCalled();
    expect(gateway.withdrawals).not.toHaveBeenCalled();
  });

  it('fails the read when the gateway cannot answer, instead of guessing a total', async () => {
    await entity('ent_down');
    await tieAction('ent_down', enacted);
    gateway.byIds.mockRejectedValueOnce(
      new ServiceUnavailableException('Governance actions are unavailable.'),
    );
    await expect(read(['ent_down'])).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    gateway.withdrawals.mockRejectedValueOnce(new Error('socket hang up'));
    await expect(read(['ent_down'])).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('a service cache answers a repeated read without the gateway', async () => {
    await entity('ent_cached');
    await tieAction('ent_cached', enacted);
    const cache = new Map();
    const cached = () =>
      readEntityFunds(
        db,
        gateway as never,
        ['ent_cached'],
        'mainnet',
        600,
        cache,
      );
    const first = await cached();
    gateway.byIds.mockClear();
    gateway.withdrawals.mockClear();
    expect(await cached()).toEqual(first);
    expect(gateway.byIds).not.toHaveBeenCalled();
    expect(gateway.withdrawals).not.toHaveBeenCalled();
  });

  it('answers from a read of 5 to 60 minutes ago and reads it again behind the answer', async () => {
    await entity('ent_stale');
    await tieAction('ent_stale', enacted);
    const service = new EntityFundsService(
      db,
      { getChainEpoch: () => Promise.resolve(600) } as never,
      gateway as never,
    );
    const awarded = async () =>
      (await service.read(['ent_stale'], 'mainnet')).get('ent_stale');
    const first = await awarded();
    const now = vi.spyOn(Date, 'now');
    try {
      const start = Date.now();
      gateway.byIds.mockClear();
      gateway.byIds.mockRejectedValueOnce(new Error('down'));
      now.mockReturnValue(start + 6 * 60_000);
      // The gateway being down does not reach the visitor.
      expect(await awarded()).toEqual(first);
      await vi.waitFor(() => expect(gateway.byIds).toHaveBeenCalledTimes(1));
      now.mockReturnValue(start + 61 * 60_000);
      gateway.byIds.mockRejectedValueOnce(
        new ServiceUnavailableException('Governance actions are unavailable.'),
      );
      await expect(awarded()).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
    } finally {
      now.mockRestore();
    }
  });

  it('reads one row for each tie, not the whole list of its round', async () => {
    const id = 'ent_narrow';
    await entity(id);
    await tieProposal(id, await groupOf(id), 'p-voted');
    const query = vi.spyOn(db, 'query');
    await read([id]);
    const at = query.mock.calls.findIndex(([sql]) =>
      sql.includes('FROM entity_proposals p'),
    );
    const [tie] = (await query.mock.results[at].value) as {
      rows: { id: string }[];
    }[];
    query.mockRestore();
    expect(tie.rows.map((row) => row.id)).toEqual(['p-voted']);

    // A list of a group with no tie here is never opened, so a broken one cannot fail the read.
    const other = await groupOf('ent_other_group');
    await db.query(
      `UPDATE funding_cycles SET record='{"proposalList":{"rows":null}}' WHERE group_slug=$1`,
      [other],
    );
    await expect(read([id])).resolves.toBeDefined();
  });

  it('a proposal carried by a tied non-treasury action keeps its own figures', async () => {
    await entity('ent_voted');
    await tieAction('ent_voted', info);
    await tieProposal('ent_voted', await groupOf('ent_voted'), 'p-voted');
    expect((await read(['ent_voted'])).get('ent_voted')).toMatchObject({
      awarded: { kind: 'amount', amount: '100000000' },
      distributed: { kind: 'amount', amount: '40000000' },
    });
  });

  describe('agreements paid in USDM (#884)', () => {
    const amaru = async (id: string, proposals: string[]) => {
      await entity(id);
      for (const proposal of proposals)
        await tieProposal(id, 'amaru', proposal);
    };
    const contributor = (slug: string) =>
      contributors.entities
        .find((e) => e.slug === slug)
        .proposals.map((p) => p.proposalId);
    beforeAll(async () => {
      await db.query(
        `INSERT INTO funding_groups(slug,position,record) VALUES('amaru',99,'{}') ON CONFLICT DO NOTHING`,
      );
      for (const { groupSlug, slug, position, ...record } of agreements.cycles)
        await db.query(
          `INSERT INTO funding_cycles(group_slug,slug,position,start_date,end_date,record) VALUES($1,$2,$3,$4,$5,$6::jsonb)`,
          [
            groupSlug,
            slug,
            position + 100,
            record.startDate,
            record.endDate,
            record,
          ],
        );
    });

    it('Sundae Labs was paid 791,390.75 USDM, and keeps the ada it was awarded', async () => {
      await amaru('ent_sundae', contributor('sundaeswap-labs'));
      const usdm = {
        kind: 'amount',
        currency: 'USDM',
        amount: '791390.75',
        source: { kind: 'reported', readAt: '2026-12-28' },
      };
      expect((await read(['ent_sundae'])).get('ent_sundae')).toMatchObject({
        awarded: { kind: 'not published' },
        paidInUsdm: usdm,
        onlyUsdm: true,
      });

      await tieProposal('ent_sundae', await groupOf('ent_sundae'), 'p-chain');
      const both = (await read(['ent_sundae'])).get('ent_sundae');
      expect(both).toMatchObject({
        awarded: { kind: 'amount', amount: '100000000' },
        paidInUsdm: usdm,
      });
      expect(both).not.toHaveProperty('onlyUsdm');
    });

    it('leaves an agreement tied to two entities out of both, and an ada agreement in the ada totals', async () => {
      const shared = 'amaru-2025-node-diversity-events';
      await amaru('ent_lead', contributor('open-the-lead'));
      await amaru('ent_partner', [shared, 'amaru-2026-networking-rksw-h1']);
      const funds = await read(['ent_lead', 'ent_partner']);
      expect(funds.get('ent_lead')).toMatchObject({
        paidInUsdm: { amount: '48462', excludesShared: 1 },
      });
      expect(funds.get('ent_partner')).toMatchObject({
        distributed: { kind: 'amount', amount: '300000000000' },
        paidInUsdm: { kind: 'not attributable' },
      });
    });
  });

  it('a supplied figure is the entity’s own, the latest wins, and it never overrides a published total', async () => {
    await entity('ent_own');
    await tieProposal('ent_own', await groupOf('ent_own'), 'p-chain');
    await supply('ent_own', 'returned', '1000000', '2026-11-01');
    await supply('ent_own', 'returned', '2000000', '2026-11-20');
    await supply('ent_own', 'awarded', '9', '2026-11-20');
    const funds = (await read(['ent_own'])).get('ent_own');
    expect(funds).toMatchObject({
      awarded: {
        kind: 'amount',
        amount: '100000000',
        source: { kind: 'on chain' },
      },
      returned: {
        kind: 'amount',
        amount: '2000000',
        source: { kind: 'entity', recordedOn: '2026-11-20' },
      },
    });
    expect(funds).toMatchObject({
      returned: { source: { kind: 'entity', recordedOn: '2026-11-20' } },
    });
    expect(
      funds?.kind === 'figures' && funds.returned.kind === 'amount'
        ? Object.keys(funds.returned.source)
        : [],
    ).toEqual(['kind', 'recordedOn']);
  });

  it('entity_figures refuses bad rows and is append-only', async () => {
    await entity('ent_rows');
    await expect(
      supply('ent_rows', 'returned', '-1', '2026-11-20'),
    ).rejects.toThrow();
    await expect(
      supply('ent_rows', 'requested', '1', '2026-11-20'),
    ).rejects.toThrow();
    await expect(
      supply('ent_rows', 'returned', '1', 'infinity'),
    ).rejects.toThrow();
    await expect(
      supply('ent_nobody', 'returned', '1', '2026-11-20'),
    ).rejects.toThrow();
    await supply('ent_rows', 'returned', '1', '2026-11-20');
    await expect(
      db.query(`UPDATE entity_figures SET amount_lovelace=2`),
    ).rejects.toThrow(/append-only/);
    await expect(db.query(`DELETE FROM entity_figures`)).rejects.toThrow(
      /append-only/,
    );
  });

  it('the migration reverses cleanly', async () => {
    const r = db.createQueryRunner();
    await r.connect();
    await r.startTransaction();
    await migration.down(r);
    expect(await r.query(`SELECT to_regclass('entity_figures') AS t`)).toEqual([
      { t: null },
    ]);
    await r.rollbackTransaction();
    await r.release();
  });
});
