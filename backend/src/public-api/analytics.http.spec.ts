import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { canonicalActionId } from 'src/governance/action-id';
import {
  FRESHNESS,
  type PublicApi,
  servePublicApi,
  STAKE,
  UPDATED,
} from '../../test/helpers/public-api';
import { errorAnswer } from './contract';

// The records start at epoch 507.
const NOW = 520;
const TX = 'c'.repeat(64);
const ID = canonicalActionId(`${TX}#0`);
const amounts = { addresses: 5, lovelace: '9007199254740993' };
const epochRow = (epoch: number, more: object) => ({
  epoch,
  observed_at: '2026-12-27T10:00:00Z',
  ...more,
});

type Series = {
  state: string;
  from: number;
  to: number;
  points: { epoch: number }[];
};

describe('analytics on /v1', () => {
  let api: PublicApi;
  /** Epochs for which the gateway has no figures. */
  let missing: Set<number>;
  const get = (path: string) => api.get(path);
  /** The figures of one analytics route by their name. */
  const figures = async (path: string) =>
    (await get(`/v1/analytics/${path}`)).body.data as Record<string, Series>;

  /** The rows of a feed from the gateway's window, up to the newest closed epoch. */
  const feed =
    (more: object, lag = 1) =>
    (_: string, { from, to }: Record<string, string | number>) => ({
      epoch: NOW,
      data: Array.from(
        { length: Math.min(Number(to), NOW - lag) - 510 + 1 },
        (_, i) => 510 + i,
      )
        .filter((epoch) => epoch >= Number(from) && !missing.has(epoch))
        .map((epoch) => epochRow(epoch, more)),
    });

  beforeEach(async () => {
    missing = new Set();
    const one = (epoch: number, row: object) => {
      if (missing.has(epoch)) throw new Error('no such epoch');
      return { epoch: NOW, data: { epoch, ...row } };
    };
    api = await servePublicApi({
      tip: () => ({
        epoch: NOW,
        data: {
          network: 'preview',
          epoch_seconds: 86_400,
          epoch_start_time: 1_798_416_000,
        },
      }),
      'delegation-count': feed({ addresses: 9, dreps: 7 }),
      'delegation-stake': feed({
        delegated_to_dreps: '1',
        automatic_options: '2',
        no_governance_delegation: '3',
        total: '6',
      }),
      'delegation-sizes': feed({
        bands: [
          'under500',
          '500to10k',
          '10kto100k',
          '100kto1m',
          '1mandmore',
        ].map((band) => ({ band, ...amounts })),
      }),
      'drep-distribution': (route) =>
        one(Number(route.split('/')[1]), {
          dreps: 9,
          active_dreps: 4,
          active_lovelace: '9007199254740993',
          inactive_lovelace: '7',
          always_abstain_lovelace: '1',
          always_no_confidence_lovelace: '2',
          concentration: { top10: 50, top25: 60, top50: 70, top100: 100 },
        }),
      treasury: (_, { from }) => {
        const epoch = Number(from);
        const { data } = one(epoch, {
          treasury: '1',
          reserves: '1',
          fees: '1',
          deposits_stake: '1',
          deposits_drep: '1',
          deposits_proposal: '9007199254740993',
        });
        return { epoch: NOW, data: [data] };
      },
      proposals: (route) =>
        route.endsWith('/tally')
          ? {
              open: false,
              power_epoch: 518,
              drep: {
                votes: { yes: 3, no: 1, abstain: 0 },
                lovelace: {
                  yes: '60',
                  no: '20',
                  abstain: '0',
                  not_voted: '20',
                  always_no_confidence: '0',
                  inactive: '100',
                },
              },
              spo: { votes: { yes: 0, no: 0, abstain: 0 }, lovelace: null },
              constitutional_committee: { yes: 0, no: 0, abstain: 0 },
            }
          : {
              epoch: NOW,
              data: [
                {
                  id: ID,
                  tx_hash: TX,
                  cert_index: 0,
                  governance_type: 'treasury_withdrawals',
                  status: 'enacted',
                  deposit: '1',
                  return_address: STAKE,
                  submitted_epoch: 512,
                  submitted_at: UPDATED,
                  expiration: 520,
                  ratified_epoch: 518,
                  enacted_epoch: 519,
                  dropped_epoch: null,
                  expired_epoch: null,
                  anchor_url: null,
                  anchor_hash: null,
                },
              ],
            },
      votes: () => [],
    });
  });

  afterEach(() => api.close());

  const NAMES = ['delegation', 'dreps', 'voting-bodies', 'governance-actions'];

  it('gives exact figures for each epoch', async () => {
    const path = '?from=518&to=519';
    const { data, freshness } = (await get(`/v1/analytics/delegation${path}`))
      .body;
    expect(freshness).toEqual({ ...FRESHNESS, epoch: NOW });
    expect(data).toMatchObject({
      period: { from: 518, to: 519 },
      delegators: {
        state: 'complete',
        reasons: [],
        latestEpoch: 519,
        updatedAt: '2026-12-27T10:00:00.000Z',
        points: [
          { epoch: 518, delegators: 7 },
          { epoch: 519, delegators: 7 },
        ],
      },
      sizes: { state: 'complete' },
    });
    const dreps = await figures(`dreps${path}`);
    expect(dreps).toMatchObject({
      votingPower: {
        points: [
          { epoch: 518, toDRepsLovelace: '9007199254740993' },
          { epoch: 519, totalLovelace: '9007199254740996' },
        ],
      },
      registeredPower: {
        points: [{ lovelace: '9007199254741000' }, {}],
      },
      turnout: {
        state: 'complete',
        points: [{ actionId: ID, closedEpoch: 518, percent: 80 }],
        average: [{ epoch: 518, percent: 80, actions: 1 }, { epoch: 519 }],
      },
      registeredTurnout: { points: [{ percent: 40 }] },
    });
    const actions = await figures(`governance-actions${path}`);
    expect(actions).toMatchObject({
      actions: {
        state: 'complete',
        figures: { submitted: 0, enacted: 1, medianEpochsToEnactment: 7 },
      },
      perEpoch: { points: [{ submitted: 0, inVoting: 0 }, {}] },
      deposits: { points: [{ lovelace: '9007199254740993' }, {}] },
    });
    const bodies = await figures(`voting-bodies${path}`);
    expect(bodies).toMatchObject({
      closedActions: 1,
      actions: {
        points: expect.arrayContaining([
          expect.objectContaining({
            actionId: ID,
            type: 'treasury-withdrawal',
            body: 'drep',
            yesPercent: 75,
            noPercent: 25,
            turnoutPercent: 80,
          }),
        ]),
      },
    });
  });

  it('gives a null with a reason and the last good date for a missing figure', async () => {
    missing.add(517);
    const path = '?from=516&to=520';
    const data = await figures(`delegation${path}`);
    expect(data).toMatchObject({
      delegators: {
        state: 'partial',
        reasons: ['gateway_delegation_count_gap'],
        latestEpoch: 519,
        updatedAt: '2026-12-27T10:00:00.000Z',
      },
      delegated: { state: 'partial' },
    });
    expect(data.delegators.points).toEqual([
      { epoch: 516, delegators: 7 },
      { epoch: 517, delegators: null },
      { epoch: 518, delegators: 7 },
      { epoch: 519, delegators: 7 },
      { epoch: 520, delegators: null },
    ]);
    const dreps = await figures(`dreps${path}`);
    expect(dreps.activeDReps).toMatchObject({
      state: 'partial',
      reasons: ['gateway_epoch_gap'],
    });
    expect(dreps.activeDReps.points[1]).toEqual({ epoch: 517, dreps: null });
    const actions = await figures(`governance-actions${path}`);
    expect(actions.deposits).toMatchObject({
      state: 'partial',
      reasons: ['deposit_history_gap'],
    });
    expect(actions.deposits.points[1]).toEqual({ epoch: 517, lovelace: null });
  });

  it('says that figures are not available, instead of giving 0', async () => {
    // This switch is off here, as it can be on Preview.
    const { changes } = await figures(`delegation?from=519`);
    const none = { delegators: null, lovelace: null };
    expect(changes).toEqual({
      state: 'unavailable',
      reasons: ['gateway_delegation_movements_not_reproducible'],
      latestEpoch: null,
      updatedAt: null,
      points: [519, 520].map((epoch) => ({
        epoch,
        first: none,
        changed: none,
        removed: none,
      })),
    });
  });

  it('marks the epochs before a record starts', async () => {
    const path = '?from=505&to=508';
    const { perEpoch, deposits } = await figures(`governance-actions${path}`);
    for (const series of [perEpoch, deposits])
      expect(series).toMatchObject({
        state: 'partial',
        reasons: ['before_first_record'],
      });
    expect(perEpoch.points[1]).toEqual({
      epoch: 506,
      submitted: null,
      inVoting: null,
    });
    expect(perEpoch.points[2]).toEqual({
      epoch: 507,
      submitted: 0,
      inVoting: 0,
    });
  });

  it('says the same for DRep figures, and calls a failed read a gap', async () => {
    const early = await figures('dreps?from=400&to=410');
    expect(early.activeDReps).toMatchObject({
      state: 'unavailable',
      reasons: ['before_first_record'],
    });
    missing.add(518);
    const later = await figures('dreps?from=518&to=519');
    expect(later.activeDReps).toMatchObject({
      state: 'partial',
      reasons: ['gateway_epoch_gap'],
    });
  });

  it('does not take an unread committee for a record that starts later', async () => {
    const read = api.chain.readGatewayGovernance;
    const answer = read.getMockImplementation();
    read.mockImplementation((route, query) =>
      route === 'committee' && query?.epoch === 519
        ? Promise.resolve({
            source: 'dbsync',
            network: 'preview',
            epoch: NOW,
            updated_at: UPDATED,
            data: {
              epoch: 519,
              no_confidence: true,
              quorum: null,
              proposal_id: null,
              members: [],
            },
          } as never)
        : answer(route, query),
    );
    const { committee } = await figures('voting-bodies?from=518&to=519');
    // Not the default of two thirds that the site shows.
    expect(committee.points[0]).toEqual({
      epoch: 518,
      seats: null,
      minimumSeats: null,
      thresholdPercent: null,
    });
    expect(committee).toMatchObject({
      state: 'partial',
      latestEpoch: 519,
      reasons: expect.not.arrayContaining(['before_first_record']),
    });
  });

  it('names what is missing from the votes of the bodies', async () => {
    api.broken.add(`proposals/${TX}`);
    const data = await figures('voting-bodies?from=518&to=519');
    expect(data).toMatchObject({
      closedActions: 1,
      actions: { reasons: ['proposal_tally_gap'], points: [] },
      byType: { reasons: ['proposal_tally_gap'] },
    });
    expect(data.actions.state).not.toBe('complete');
    expect(data.committee.points).toHaveLength(2);
  });

  it.each(NAMES)(
    'answers 503 for %s without the current epoch',
    async (name) => {
      api.broken.add('tip');
      const { status, body } = await get(`/v1/analytics/${name}`);
      expect(status).toBe(503);
      expect(errorAnswer.parse(body)).toEqual(body);
    },
  );

  it.each([
    'from=519&to=518',
    'from=521',
    'from=-1',
    'to=x',
    'from=420&to=520',
  ])('refuses the period %s', async (query) => {
    for (const name of NAMES) {
      const { status, body } = await get(`/v1/analytics/${name}?${query}`);
      expect([name, status]).toEqual([name, 400]);
      expect(errorAnswer.parse(body)).toEqual(body);
    }
  });

  it('ends the period at the current epoch', async () => {
    const { period } = await figures(`delegation?from=500&to=999`);
    expect(period).toEqual({ from: 500, to: NOW });
  });
});
