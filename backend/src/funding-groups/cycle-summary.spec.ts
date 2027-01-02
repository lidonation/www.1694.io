import {
  Global,
  INestApplication,
  Module,
  NotFoundException,
} from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import type { GovernanceTally } from '../common/governance-tally.types';
import { cycleFigures } from './chain-vendor-contracts';
import {
  VENDOR_CONTRACT_READER,
  type CycleSummary,
  type VendorContractReader,
} from './cycle-summary.contract';
import { emptyTreasuryRecord } from '../../test/treasury-ledger';
import { CYCLE_CONTRACTS } from '../treasury-contracts/action-distribution';
import { MANDATE_TALLY_READER } from './cycle-summary.service';
import catalogue from './data/catalogue-v2.json';
import deferred from './data/deferred-cycles.json';
import { FundingGroupsModule } from './funding-groups.module';
import { cycleSchema, groupSchema } from './funding-groups.schema';
import { FundingGroupsService } from './funding-groups.service';

const group = (slug: string) =>
  groupSchema.parse(catalogue.groups.find((g) => g.slug === slug));
const cycle = (slug: string) => {
  const imported = catalogue.cycles.find((c) => c.slug === slug);
  if (imported) return cycleSchema.parse(imported);
  const held = deferred.find((c) => c.slug === slug);
  if (!held) throw new Error(`Missing fixture ${slug}`);
  return cycleSchema.parse({
    ...held,
    startDate: '2025-01-01',
    endDate: '2027-01-01',
  });
};

const scope = (slug: string) => {
  const record =
    slug === 'fixture-open'
      ? { ...cycle('2025-cardano-budget'), slug, state: 'open' as const }
      : cycle(slug);
  return { group: group(record.groupSlug), cycle: record };
};

/** The cycles' own contracts, with round figures. treasury-contracts.sql.spec.ts has the real ones. */
const vendorRead = vi.fn<VendorContractReader['read']>(
  (groupSlug, cycleSlug, awarded) => {
    const ids = CYCLE_CONTRACTS[`${groupSlug}/${cycleSlug}`] ?? [
      'f'.repeat(56),
    ];
    const ref = `${'a'.repeat(64)}#0`;
    const pays = !groupSlug.startsWith('amaru');
    const project = { ref, instanceId: ids[0], projectId: 'project' };
    const milestone = {
      asset: 'lovelace',
      label: null as string | null,
      claimFrom: '2026-09-01T00:00:00Z',
      changedTx: 'c'.repeat(64),
      changedAt: '2026-09-02T00:00:00Z',
    };
    return Promise.resolve(
      cycleFigures(
        {
          ...emptyTreasuryRecord(),
          tracked: true,
          matches: pays ? [{ ...project, tracking: 'project' }] : [],
          sharing: pays ? [project] : [],
          contracts: ids.map((instanceId) => ({
            instanceId,
            moves: [],
            scriptHash: 'c'.repeat(56),
            label: null,
            registryTx: 'b'.repeat(64),
            readBlock: 14_366_359,
            readAt: '2026-12-27T12:00:00Z',
            unbalancedSince: null,
            held: {},
            uncollected: '0',
            flows: {
              withdrawal: { lovelace: '300000000' },
              ...(groupSlug === 'alphagrowth'
                ? {}
                : { returned: { lovelace: '7000000' } }),
            },
            returns:
              groupSlug === 'alphagrowth'
                ? []
                : [
                    {
                      txHash: 'd'.repeat(64),
                      time: '2026-10-20T15:53:23Z',
                      lovelace: '7000000',
                    },
                  ],
            actions: [ref],
          })),
          projects: pays
            ? [
                {
                  instanceId: ids[0],
                  projectId: 'project',
                  title: null,
                  kindOfWork: null,
                  onSundae: true,
                  flows: {
                    paid: { lovelace: '118800000' },
                    cancelled: { lovelace: '5' },
                  },
                  paidByMonth: [{ month: '2026-09', lovelace: '118800000' }],
                  milestones: [
                    {
                      ...milestone,
                      position: 1,
                      amount: '118800000',
                      state: 'paid',
                    },
                    {
                      ...milestone,
                      position: 2,
                      amount: '240000',
                      state: 'scheduled',
                    },
                  ],
                },
              ]
            : [],
        },
        [ref],
        CYCLE_CONTRACTS[`${groupSlug}/${cycleSlug}`] ?? [],
        awarded,
      ),
    );
  },
);
const tallyRead = vi.fn((): Promise<GovernanceTally | undefined> =>
  Promise.resolve(undefined),
);
const findCycle = vi.fn((groupSlug: string, cycleSlug: string) => {
  const record = scope(cycleSlug);
  if (record.group.slug !== groupSlug)
    return Promise.reject(new NotFoundException({ code: 'unknown_cycle' }));
  return Promise.resolve(record);
});

@Global()
@Module({
  providers: [{ provide: getDataSourceToken(), useValue: {} }],
  exports: [getDataSourceToken()],
})
class StubDatabaseModule {}

function bodyOf<K extends CycleSummary['kind']>(
  result: request.Response,
  kind: K,
) {
  const body = result.body as CycleSummary;
  expect(body.kind).toBe(kind);
  return body as Extract<CycleSummary, { kind: K }>;
}

describe('public whole-cycle summary', () => {
  let app: INestApplication<Server>;
  const route = (groupSlug: string, cycleSlug: string) =>
    `/funding-groups/${groupSlug}/cycles/${cycleSlug}/summary`;
  const get = (url: string) => request(app.getHttpServer()).get(url);

  beforeAll(async () => {
    const testModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        StubDatabaseModule,
        FundingGroupsModule,
      ],
    })
      .overrideProvider(FundingGroupsService)
      .useValue({ findCycle })
      .overrideProvider(BlockfrostService)
      .useValue({})
      .overrideProvider(VENDOR_CONTRACT_READER)
      .useValue({ read: vendorRead })
      .overrideProvider(MANDATE_TALLY_READER)
      .useValue(tallyRead)
      .compile();
    app = testModule.createNestApplication<INestApplication<Server>>();
    await app.init();
  });

  afterAll(async () => app?.close());

  it('uses only the group and cycle and returns the full partition of the award', async () => {
    const url = route('intersect', '2025-cardano-budget');
    const base = await get(url)
      .expect(200)
      .expect('Cache-Control', 'public, max-age=60');
    const filtered = await get(
      `${url}?search=missing&categories=bogus&onchain=not-linked&page=2`,
    ).expect(200);
    expect(filtered.body).toEqual(base.body);
    const { cards, series } = bodyOf(base, 'closed-per-proposal');
    expect(Object.keys(cards)).toEqual([
      'reachedChain',
      'governanceOutcome',
      'awardedAndDistributed',
      'returnedToTreasury',
    ]);
    expect(cards.reachedChain).toMatchObject({
      linked: { state: 'measured', value: 39 },
      submitted: { state: 'reported', value: 194 },
    });
    expect(cards.governanceOutcome).toMatchObject({
      value: { enacted: 37, notRatified: 2, inVoting: 0 },
    });
    const { awarded, distribution } = cards.awardedAndDistributed;
    expect(distribution).toMatchObject({
      source: { name: 'Cardano treasury contracts', readAt: '2026-12-27' },
      value: { paid: '118800000', scheduled: '240000', cancelled: '5' },
    });
    if (!('value' in distribution) || !('value' in awarded))
      throw new Error('Expected two available figures');
    expect(
      Object.values(distribution.value).reduce(
        (acc, part) => acc + BigInt(part),
        0n,
      ),
    ).toBe(BigInt(awarded.value));
    expect(series.onChain).toMatchObject({
      value: { linked: 39, notLinked: 155 },
    });
    expect(series.withdrawalsByMonth?.value[0]).toEqual({
      month: '2026-09',
      amount: '118800000',
    });
    expect(cards.returnedToTreasury).toMatchObject({
      value: { amount: '7000000' },
    });
    expect((base.body as CycleSummary).contracts).toHaveLength(1);
    expect((base.body as CycleSummary).reading).toMatchObject({
      block: 14_366_359,
    });
    expect(
      series.returnedToTreasury?.value.transactions.map(({ amount }) => amount),
    ).toEqual(['7000000']);
  });

  it('serves the open set without substituting historical counts or zeros', async () => {
    const { cards, series } = bodyOf(
      await get(route('intersect', 'fixture-open')).expect(200),
      'open-per-proposal',
    );
    expect(Object.keys(cards)).toEqual([
      'submissions',
      'currentStep',
      'poll',
      'requestLimit',
    ]);
    expect(cards.submissions.count.state).toBe('not imported');
    expect(cards.submissions.count).not.toHaveProperty('value');
    expect(series).toEqual({});
  });

  it('reads the open step, submission totals, threshold and limit from curated figures', async () => {
    const record = scope('fixture-open');
    record.cycle.reportedFigures = Object.entries({
      submitted_count: 13,
      requested_ada: 31.25,
      current_step: 'drep-signalling',
      current_step_ends_at: '2026-12-07T00:00:00Z',
      above_threshold_count: 6,
      budget_limit_ada: 40,
    }).map(([metric, value]) => ({
      metric,
      value,
      sourceName: 'Example cycle’s published statement',
      url: 'https://example.com/current-cycle',
      readAt: '2026-12-01',
      mark: 'reported',
      note: 'Synthetic test record',
    }));
    findCycle.mockResolvedValueOnce(record);
    const { cards } = bodyOf(
      await get(route('intersect', 'fixture-open')).expect(200),
      'open-per-proposal',
    );
    expect(cards).toMatchObject({
      submissions: {
        count: { state: 'reported', value: 13 },
        requested: { value: '31250000' },
      },
      currentStep: {
        value: { key: 'drep-signalling', endsAt: '2026-12-07T00:00:00Z' },
      },
      poll: { value: { aboveThreshold: 6, threshold: 50, comparison: 'gt' } },
      requestLimit: { limit: { state: 'reported', value: '40000000' } },
    });
  });

  it('uses the mandate and preserves zero treasury returns and a one-ada report difference', async () => {
    const tally: GovernanceTally = {
      votingBodies: ['drep', 'committee'],
      bootstrapPhase: false,
      securityRelevant: null,
      evaluationEpoch: 576,
      tallyState: 'final',
      tallies: [],
    };
    tallyRead.mockResolvedValueOnce({
      ...tally,
      drep_yes_count: 3,
      drep_yes_stake: 1.5,
    } as GovernanceTally);
    const { cards, series, bySource } = bodyOf(
      await get(route('cardano-builder-dao', 'round-1')).expect(200),
      'lump-sum',
    );
    expect(Object.keys(cards)).toEqual([
      'lumpSum',
      'awards',
      'distribution',
      'returnedToTreasury',
    ]);
    expect(tallyRead).toHaveBeenCalledWith(
      scope('round-1').cycle.mandateActionId,
    );
    expect(cards.lumpSum.vote).toMatchObject({ state: 'measured' });
    expect('value' in cards.lumpSum.vote && cards.lumpSum.vote.value).toEqual(
      tally,
    );
    expect(cards.returnedToTreasury).toMatchObject({
      value: {
        amount: '0',
        scanned:
          'None in the round 1 payout. What the DAO returned later is shown with round 2.',
        transactions: [],
      },
    });
    expect(
      bySource.find(({ metric }) => metric === 'lump_sum_ada')?.reportState,
    ).toBe('no figure from the group');
    const distribution = bySource.find(
      ({ metric }) => metric === 'distributed_ada',
    );
    expect(distribution?.primary).toMatchObject({
      value: '5541336000000',
      source: { readAt: '2026-11-19' },
    });
    expect(distribution?.reports[0]).toMatchObject({
      difference: '1000000',
      figure: { value: 5541335, source: { readAt: '2026-11-19' } },
    });
    expect(series).not.toHaveProperty('onChain');
  });

  it('distinguishes Amaru scopes and AlphaGrowth releases from unpublished recipient payments', async () => {
    const amaru = bodyOf(
      await get(route('amaru', 'amaru-treasury-withdrawal-2025')).expect(200),
      'closed-per-proposal',
    );
    const prime = bodyOf(
      await get(route('alphagrowth', 'cardano-prime')).expect(200),
      'lump-sum',
    );
    expect(amaru.cards.awardedAndDistributed.paid.state).toBe('not published');
    expect(amaru.cards.awardedAndDistributed.paid).not.toHaveProperty('value');
    expect(amaru.series.byScope?.value).toEqual(
      ['marketing', 'mercenaries', 'consensus', 'ledger', 'contingency'].map(
        (label) => ({ label, awarded: '300000000', returned: '7000000' }),
      ),
    );
    expect(amaru.cards.returnedToTreasury).toMatchObject({
      value: { amount: '35000000' },
    });
    expect(prime.cards.awards.made.state).toBe('not published');
    expect(prime.cards.distribution).toMatchObject({
      distributed: { state: 'not published' },
      releasedToProgramme: { state: 'measured', value: '118800000' },
    });
    expect(
      prime.series.releases?.value.map(({ label, withdrawn }) => [
        label.slice(0, 4),
        withdrawn,
      ]),
    ).toEqual([
      ['M1.1', true],
      ['M1.2', false],
    ]);
    expect(prime.series.plannedSplit?.state).toBe('reported');
    expect(prime.series).not.toHaveProperty('awardedAndDistributed');
  });

  it('keeps each release’s name when an earlier milestone was replaced', async () => {
    const answer = await vendorRead.getMockImplementation()(
      'alphagrowth',
      'cardano-prime',
      '120000000000000',
    );
    vendorRead.mockResolvedValueOnce({
      ...answer,
      milestones: {
        ...answer.milestones,
        value: answer.milestones.value.slice(1),
      },
    });
    const { series } = bodyOf(
      await get(route('alphagrowth', 'cardano-prime')).expect(200),
      'lump-sum',
    );
    expect(series.releases?.value).toEqual([
      {
        label: 'M1.2 Operating Group and custody readiness; balance release',
        amount: '240000',
        withdrawn: false,
      },
    ]);
  });

  it('isolates vendor failure and prevents caching or falling back to stale vendor money', async () => {
    vendorRead.mockRejectedValueOnce(new Error('Vendor offline'));
    const { cards, series } = bodyOf(
      await get(route('intersect', '2025-cardano-budget'))
        .expect(200)
        .expect('Cache-Control', 'no-store'),
      'closed-per-proposal',
    );
    expect(cards.awardedAndDistributed).toMatchObject({
      awarded: { value: '270531507000000' },
      distribution: { state: 'failed' },
      paid: { state: 'failed' },
    });
    expect(cards.awardedAndDistributed.paid).not.toHaveProperty('value');
    expect(cards.returnedToTreasury).toMatchObject({ state: 'failed' });
    expect(cards.returnedToTreasury).not.toHaveProperty('value');
    expect(cards.reachedChain.linked).toMatchObject({ value: 39 });
    expect(series).not.toHaveProperty('withdrawalsByMonth');
    expect(series).not.toHaveProperty('awardedAndDistributed');
  });

  it('does not cache a lump-sum summary whose mandate tally failed', async () => {
    tallyRead.mockRejectedValueOnce(new Error('Database offline'));
    const { cards } = bodyOf(
      await get(route('cardano-builder-dao', 'round-1'))
        .expect(200)
        .expect('Cache-Control', 'no-store'),
      'lump-sum',
    );
    expect(cards.lumpSum.vote.state).toBe('failed');
    expect(cards.awards.applications).toMatchObject({
      state: 'reported',
      value: 27,
    });
  });

  it('treats group-level publications as reporting for closed per-proposal comparisons', async () => {
    const { bySource } = bodyOf(
      await get(route('intersect', '2025-cardano-budget')).expect(200),
      'closed-per-proposal',
    );
    expect(bySource.map(({ reportState }) => reportState)).toEqual([
      'no figure from the group',
      'no figure from the group',
      'no figure from the group',
    ]);
  });

  it('gives a reason, never zero, where the treasury job has not run', async () => {
    vendorRead.mockResolvedValueOnce(
      cycleFigures(
        emptyTreasuryRecord(),
        [],
        CYCLE_CONTRACTS['intersect/cardano-budget-2026'],
        '1',
      ),
    );
    const { cards, series } = bodyOf(
      await get(route('intersect', 'cardano-budget-2026')).expect(200),
      'closed-per-proposal',
    );
    for (const figure of [
      cards.returnedToTreasury,
      cards.awardedAndDistributed.paid,
      cards.awardedAndDistributed.distribution,
    ]) {
      expect(figure).toMatchObject({
        state: 'not imported',
        reason: 'Treasury tracking is not running on this site.',
      });
      expect(figure).not.toHaveProperty('value');
    }
    expect(series).not.toHaveProperty('returnedToTreasury');
  });

  it('omits by-scope figures when the recorded scopes have no published labels', async () => {
    const { series } = bodyOf(
      await get(route('amaru', 'amaru-treasury-withdrawal-2026')).expect(200),
      'closed-per-proposal',
    );
    expect(series).not.toHaveProperty('byScope');
  });

  it('does not serve historical records across funding groups', async () => {
    await get(route('amaru', 'round-1')).expect(404);
  });
});
