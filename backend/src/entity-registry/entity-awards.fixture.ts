import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { vi } from 'vitest';
import catalystRows from '../../test/fixtures/catalyst-explorer-2026-12-28.json';
import { actionReads, chainAction } from '../../test/gateway-actions.fake';
import {
  createTreasuryTables,
  loadTreasuryLedger,
} from '../../test/treasury-ledger';
import { upstreamProposalSchema } from '../catalyst/shared/upstream';
import type { GatewayAction } from '../governance/gateway-actions';
import { FundingGroups1796175000000 } from '../migrations/1796175000000-FundingGroups';
import { CycleProposalLists1796202000000 } from '../migrations/1796202000000-CycleProposalLists';
import { BudgetCycleSnapshots1796217000000 } from '../migrations/1796217000000-BudgetCycleSnapshots';
import { FundingDirectoryIdentity1796389800000 } from '../migrations/1796389800000-FundingDirectoryIdentity';
import { EntityRegistry1796400000000 } from '../migrations/1796400000000-EntityRegistry';
import { EntitySuppliedFigures1796410000000 } from '../migrations/1796410000000-EntitySuppliedFigures';
import { EntityProfileProvenance1796412000000 } from '../migrations/1796412000000-EntityProfileProvenance';
import { BudgetCloseFromGateway1796425500000 } from '../migrations/1796425500000-BudgetCloseFromGateway';
import { EntityMerges1796425500000 } from '../migrations/1796425500000-EntityMerges';
import { EntityTieRoles1797001008000 } from '../migrations/1797001008000-EntityTieRoles';
import { BudgetUpstreamStorage1797001009000 } from '../migrations/1797001009000-BudgetUpstreamStorage';
import { BudgetUpstreamVoterSync1797001010000 } from '../migrations/1797001010000-BudgetUpstreamVoterSync';
import { BudgetUpstreamFreeze1797001012000 } from '../migrations/1797001012000-BudgetUpstreamFreeze';
import { IntersectGrantRounds1797001108000 } from '../migrations/1797001108000-IntersectGrantRounds';
import { EntityDRepLinks1798200838000 } from '../migrations/1798200838000-EntityDRepLinks';
import { AlphaGrowthPrimeGrants1798376400000 } from '../migrations/1798376400000-AlphaGrowthPrimeGrants';
import { BuilderDaoRounds1798435200000 } from '../migrations/1798435200000-BuilderDaoRounds';
import { AmaruAgreements1798441200000 } from '../migrations/1798441200000-AmaruAgreements';
import enactedWithdrawals from '../treasury-matches/data/enacted-withdrawals-2026-12-27.fixture.json';
import { hasCatalystProposals } from './catalyst-groups';
import v3 from './data/public-record-2026-12-21-v3.json';
import { seedEntityCatalogueWith } from './entity-registry.seed';

const paid = new Map(
  enactedWithdrawals.map(({ actionId, withdrawals }) => [
    actionId,
    withdrawals,
  ]),
);
export const treasuryAction = (
  ref: string,
  enactedEpoch: number | null = 580,
) =>
  chainAction(ref, {
    governance_type: 'treasury_withdrawals',
    ratified_epoch: enactedEpoch && enactedEpoch - 1,
    enacted_epoch: enactedEpoch,
  });

/** The withdrawals as the chain gives them. A test replaces `actions` to change what happened. */
export function fakeChain() {
  const chain = { actions: [] as GatewayAction[] };
  const reads = actionReads(() =>
    Promise.resolve({
      actions: chain.actions,
      updatedAt: '2026-12-28T10:00:00.000Z',
      epoch: 700,
    }),
  );
  const gateway = {
    ...reads,
    byIds: vi.fn(reads.byIds),
    point: () =>
      Promise.resolve({ updatedAt: '2026-12-28T10:00:00.000Z', epoch: 700 }),
    anchor: (action: GatewayAction) =>
      Promise.resolve({
        state: 'match',
        document: { body: { title: `Action ${action.cert_index}` } },
      }),
    withdrawals: (action: GatewayAction) =>
      Promise.resolve(paid.get(`${action.tx_hash}#${action.cert_index}`) ?? []),
    epochBounds: () =>
      Promise.resolve(
        new Map([
          [
            580,
            {
              start: '2026-01-15T21:44:51.000Z',
              end: '2026-01-20T21:44:51.000Z',
            },
          ],
        ]),
      ),
  };
  const reset = () => {
    chain.actions = [...paid.keys()].map((ref) => treasuryAction(ref));
  };
  return Object.assign(chain, { gateway, reset });
}

/** The saved Project Catalyst proposals of each entity. */
export function fakeCatalyst() {
  const catalyst = { readRows: vi.fn(), known: vi.fn() };
  const reset = () => {
    catalyst.readRows.mockImplementation((slug: keyof typeof catalystRows) =>
      Promise.resolve({
        rows: (catalystRows[slug] ?? []).map((row) =>
          upstreamProposalSchema.parse(row),
        ),
        readAt: '2026-12-28T12:00:00.000Z',
      }),
    );
    catalyst.known.mockImplementation(async (slugs: string[]) => {
      const linked = slugs.filter(hasCatalystProposals);
      const rows = await Promise.all(
        linked.map((slug) => catalyst.readRows(slug) as Promise<unknown>),
      );
      return new Map(linked.map((slug, i) => [slug, rows[i]]));
    });
  };
  return Object.assign(catalyst, { reset });
}

/** The registry and funding rounds as published on 28 December 2026, in a schema of their own. */
export async function awardsRegistry(url: string) {
  const schema = `entity_awards_${randomUUID().replaceAll('-', '')}`;
  const admin = await new DataSource({ type: 'postgres', url }).initialize();
  await admin.query(`CREATE SCHEMA "${schema}"`);
  const db = await new DataSource({
    type: 'postgres',
    url,
    schema,
    extra: { options: `-c search_path=${schema}` },
    migrations: [
      FundingGroups1796175000000,
      CycleProposalLists1796202000000,
      BudgetCycleSnapshots1796217000000,
      FundingDirectoryIdentity1796389800000,
      EntityRegistry1796400000000,
      EntitySuppliedFigures1796410000000,
      EntityProfileProvenance1796412000000,
      BudgetCloseFromGateway1796425500000,
      EntityMerges1796425500000,
      EntityTieRoles1797001008000,
      BudgetUpstreamStorage1797001009000,
      BudgetUpstreamVoterSync1797001010000,
      BudgetUpstreamFreeze1797001012000,
      IntersectGrantRounds1797001108000,
      EntityDRepLinks1798200838000,
    ],
  }).initialize();
  await db.runMigrations();
  await db.transaction((tx) => seedEntityCatalogueWith(tx, v3));
  for (const migration of [
    new AlphaGrowthPrimeGrants1798376400000(),
    new BuilderDaoRounds1798435200000(),
    new AmaruAgreements1798441200000(),
  ])
    await db.transaction((tx) => migration.up(tx.queryRunner));
  // Budget proposals that no round stores are in the synced copy of Intersect's budget process.
  await db.query(`
    INSERT INTO budget_upstream_source(group_slug,cycle_slug,module_vote_slug,last_success_at)
      SELECT group_slug,slug,'fixture',now() FROM funding_cycles WHERE group_slug='intersect' ORDER BY position LIMIT 1;
    INSERT INTO budget_upstream_proposal(group_slug,cycle_slug,ballot_proposal_id,payload,read_at)
      SELECT DISTINCT s.group_slug,s.cycle_slug,p.proposal_id,'{"ballot":{"title":"Budget proposal"}}'::jsonb,now()
      FROM entity_proposals p JOIN budget_upstream_source s ON s.group_slug=p.proposal_source
      WHERE p.proposal_id ~ '^[a-f0-9]{24}$'`);
  await createTreasuryTables(db);
  await loadTreasuryLedger(db);
  const destroy = async () => {
    await db.destroy();
    await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await admin.destroy();
  };
  return { db, destroy };
}
