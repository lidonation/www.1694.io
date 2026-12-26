import { z } from 'zod';
import { adaAmountSchema, lovelaceAsAda, pageUrlSchema } from './fields';
import type { PublicFetcher } from './public-fetcher';
import { defineTool } from './tool';
import { readOrNull, ToolError } from './tool-error';

/** Epochs or closed actions listed after the headline figures. */
const RECENT = 3;

const count = z.int().nonnegative();
const percent = z.number().min(0).max(100);
const lovelace = z
  .string()
  .regex(/^\d+$/)
  .transform((amount) => BigInt(amount));
const status = z.enum(['complete', 'partial', 'unavailable']);
const period = z.object({ from: count, to: count });
const epochCount = z.object({ epoch: count, count });

const ada = (amount: bigint) => lovelaceAsAda.parse(String(amount));
const oneDecimal = (value: number) => Math.round(value * 10) / 10;
const rounded = (value: number | null | undefined) =>
  typeof value === 'number' ? oneDecimal(value) : null;

/** Points of one figure by epoch. An unavailable one has none to trust. */
const series = <Point extends z.ZodType>(point: Point) =>
  z
    .object({
      status,
      reason: z.string().nullish(),
      latestEpoch: count.nullable(),
      updatedAt: z.string().nullable(),
      points: z.array(point),
    })
    .transform((read) =>
      read.status === 'unavailable'
        ? { ...read, points: [], updatedAt: null }
        : read,
    );

/** One card of the treasury and actions pages; read it with `readPart`. */
const part = <Data extends z.ZodType>(data: Data) =>
  z.object({
    status,
    source: z.object({ readAt: z.string().nullable() }),
    data: data.nullable(),
  });

/** What a card says. An unavailable one says nothing to trust. */
function readPart<Data>(card: {
  status: z.output<typeof status>;
  source: { readAt?: string | null };
  data?: Data | null;
}) {
  const known = card.status !== 'unavailable';
  return {
    complete: card.status === 'complete',
    updatedAt: known ? card.source.readAt : null,
    data: known ? (card.data ?? null) : null,
  };
}

const at = <Point extends { epoch: number }>(
  points: readonly Point[],
  epoch: number,
) => points.find((point) => point.epoch === epoch);

/** The latest epochs of the period, newest first. */
const latestEpochs = (last: number, first: number) =>
  Array.from({ length: RECENT }, (_, age) => last - age).filter(
    (epoch) => epoch >= first,
  );

/** Optional and null alike, because the frontend compiles without strict nulls. */
type Dated = { updatedAt?: string | null };

const newestDate = (...parts: Dated[]) =>
  parts
    .flatMap(({ updatedAt }) => updatedAt ?? [])
    .sort()
    .at(-1);

/** An unavailable part has no date to trust. */
const datedPart = (read: Dated & { status: z.output<typeof status> }): Dated =>
  read.status === 'unavailable' ? {} : read;

const nullableCount = count.nullable();
const nullableAda = adaAmountSchema.nullable();
const nullablePercent = percent.nullable().describe('From 0 to 100.');

/** What each topic adds to its figures. */
const heading = (
  raw: { period: z.output<typeof period>; chainEpoch?: number | null },
  ...parts: Dated[]
) => ({
  period: raw.period,
  epoch: raw.chainEpoch ?? undefined,
  updatedAt: newestDate(...parts),
});

const delegationShape = z.object({
  asOfEpoch: nullableCount.describe('The last settled epoch.'),
  stakedAda: nullableAda,
  delegatedAda: nullableAda.describe('To a DRep or an automatic option.'),
  delegatedPercent: nullablePercent,
  delegators: nullableCount.describe('Stake addresses that chose a DRep.'),
  delegatorsChange: z.int().nullable(),
  changedAddresses: nullableCount.describe(
    'Addresses that switched DRep in the period.',
  ),
  changedAda: nullableAda,
  under500AdaPercent: nullablePercent.describe(
    'Share of delegators with less than 500 ada.',
  ),
  under500AdaStakePercent: nullablePercent.describe(
    'Share of the ada delegated to DReps that they hold.',
  ),
  recent: z.array(
    z.object({
      epoch: count,
      toDRepsAda: nullableAda,
      automaticOptionsAda: nullableAda,
      notDelegatedAda: nullableAda,
      delegators: nullableCount,
    }),
  ),
});

const sizes = z.object({
  epoch: count,
  bands: z.array(
    z.object({
      id: z.string(),
      delegatorShare: percent.nullable(),
      lovelaceShare: percent.nullable(),
    }),
  ),
});

const delegationResponse = z.object({
  period,
  chainEpoch: count,
  stakedAda: series(
    z.object({
      epoch: count,
      delegatedToDReps: lovelace,
      automaticOptions: lovelace,
      noGovernanceDelegation: lovelace,
      total: lovelace,
    }),
  ),
  changes: z.object({ status, updatedAt: z.string().nullable() }),
  delegators: series(epochCount),
  sizes: series(sizes),
  latestSize: sizes.nullable(),
  changedInPeriod: z.object({
    addresses: count.nullable(),
    lovelace: lovelace.nullable(),
  }),
});

async function readDelegation(api: PublicFetcher) {
  const raw = await api.get(['analytics', 'delegation'], delegationResponse);
  const { from, to } = raw.period;
  // As on the page: when only the last epoch is not settled yet, the figure
  // is that of the newest settled one. A missing settled epoch stays missing.
  const newest = <Point extends { epoch: number }>(read: {
    reason?: string | null;
    points: Point[];
  }) =>
    read.reason === 'latest_epoch_not_settled'
      ? read.points
          .filter(({ epoch }) => epoch <= to)
          .reduce<Point | undefined>(
            (found, point) =>
              found && found.epoch > point.epoch ? found : point,
            undefined,
          )
      : at(read.points, to);

  const staked = newest(raw.stakedAda);
  const delegated = staked && staked.delegatedToDReps + staked.automaticOptions;
  const delegators = newest(raw.delegators);
  const first = at(raw.delegators.points, from);
  let size = newest(raw.sizes);
  if (raw.sizes.reason !== 'latest_epoch_not_settled')
    size =
      raw.sizes.status !== 'unavailable' && raw.latestSize?.epoch === to
        ? raw.latestSize
        : undefined;
  const small = size?.bands.find(({ id }) => id === 'under500');
  const changed =
    raw.changes.status === 'unavailable' ? undefined : raw.changedInPeriod;
  const last = staked?.epoch ?? delegators?.epoch;
  return {
    ...heading(
      raw,
      raw.stakedAda,
      raw.delegators,
      raw.sizes,
      datedPart(raw.changes),
    ),
    figures: {
      delegation: {
        asOfEpoch: last ?? null,
        stakedAda: staked ? ada(staked.total) : null,
        delegatedAda: delegated === undefined ? null : ada(delegated),
        delegatedPercent:
          staked && delegated !== undefined && staked.total > BigInt(0)
            ? oneDecimal(
                Number((delegated * BigInt(1_000_000)) / staked.total) / 10_000,
              )
            : null,
        delegators: delegators?.count ?? null,
        delegatorsChange:
          delegators && first ? delegators.count - first.count : null,
        changedAddresses: changed?.addresses ?? null,
        changedAda:
          typeof changed?.lovelace === 'bigint' ? ada(changed.lovelace) : null,
        under500AdaPercent: rounded(small?.delegatorShare),
        under500AdaStakePercent: rounded(small?.lovelaceShare),
        recent: (last === undefined ? [] : latestEpochs(last, from)).map(
          (epoch) => {
            const stake = at(raw.stakedAda.points, epoch);
            return {
              epoch,
              toDRepsAda: stake ? ada(stake.delegatedToDReps) : null,
              automaticOptionsAda: stake ? ada(stake.automaticOptions) : null,
              notDelegatedAda: stake ? ada(stake.noGovernanceDelegation) : null,
              delegators: at(raw.delegators.points, epoch)?.count ?? null,
            };
          },
        ),
      },
    },
  };
}

const drepsShape = z.object({
  activeDReps: nullableCount.describe('Can vote in this epoch.'),
  registeredDReps: nullableCount.describe('Active and inactive.'),
  now: z
    .object({ activeDReps: count, registeredDReps: count })
    .nullable()
    .describe('At the last refresh. The other figures are per epoch.'),
  votingPowerAda: nullableAda.describe(
    'Delegated to active DReps, without the automatic options.',
  ),
  votingPowerChangeAda: nullableAda,
  top10Percent: nullablePercent.describe('Voting power of the 10 largest.'),
  turnout: z
    .object({
      averagePercent: percent,
      actions: count,
      throughEpoch: count.describe('The average covers six epochs up to it.'),
    })
    .nullable()
    .optional()
    .describe('Voting power that voted on closed actions.'),
  recent: z.array(
    z.object({
      epoch: count,
      activeDReps: nullableCount,
      registeredDReps: nullableCount,
      votingPowerAda: nullableAda,
      top10Percent: nullablePercent,
    }),
  ),
});

const drepsResponse = z.object({
  period,
  chainEpoch: count,
  votingPower: series(z.object({ epoch: count, delegatedToDReps: lovelace })),
  concentration: series(z.object({ epoch: count, top10: percent.nullable() })),
  registeredDReps: series(epochCount),
  activeDReps: series(epochCount),
  turnout: z.object({
    status,
    updatedAt: z.string().nullable(),
    rollingAverage: z.array(
      z.object({
        epoch: count,
        percentage: percent.nullable(),
        actionCount: count,
      }),
    ),
  }),
});

async function readDReps(api: PublicFetcher) {
  const [raw, metrics] = await Promise.all([
    api.get(['analytics', 'dreps'], drepsResponse),
    readOrNull(
      api.get(
        ['misc', 'metrics'],
        z.object({ totalActiveDReps: count, totalRegisteredDReps: count }),
      ),
    ),
  ]);
  const { from, to } = raw.period;
  const averages =
    raw.turnout.status === 'unavailable' ? [] : raw.turnout.rollingAverage;
  const last = at(averages, to);
  // As on the page: when no action closed lately, the last known average.
  const average =
    last?.actionCount === 0 && last.percentage === null
      ? averages.findLast(
          ({ epoch, actionCount, percentage }) =>
            epoch < to && actionCount > 0 && percentage !== null,
        )
      : last;
  let turnout: z.input<typeof drepsShape>['turnout'] = null;
  if (typeof average?.percentage === 'number')
    turnout = {
      averagePercent: oneDecimal(average.percentage),
      actions: average.actionCount,
      throughEpoch: average.epoch,
    };
  else if (last?.actionCount === 0) turnout = undefined;
  const power = at(raw.votingPower.points, to)?.delegatedToDReps;
  const firstPower = at(raw.votingPower.points, from)?.delegatedToDReps;
  const figuresAt = (epoch: number) => {
    const stake = at(raw.votingPower.points, epoch);
    return {
      activeDReps: at(raw.activeDReps.points, epoch)?.count ?? null,
      registeredDReps: at(raw.registeredDReps.points, epoch)?.count ?? null,
      votingPowerAda: stake ? ada(stake.delegatedToDReps) : null,
      top10Percent: rounded(at(raw.concentration.points, epoch)?.top10),
    };
  };
  return {
    ...heading(
      raw,
      raw.votingPower,
      raw.concentration,
      raw.registeredDReps,
      raw.activeDReps,
      datedPart(raw.turnout),
    ),
    figures: {
      dreps: {
        ...figuresAt(to),
        now: metrics && {
          activeDReps: metrics.totalActiveDReps,
          registeredDReps: metrics.totalRegisteredDReps,
        },
        votingPowerChangeAda:
          power === undefined || firstPower === undefined
            ? null
            : ada(power - firstPower),
        turnout,
        recent: latestEpochs(to, from).map((epoch) => ({
          epoch,
          ...figuresAt(epoch),
        })),
      },
    },
  };
}

const actionsShape = z.object({
  submitted: nullableCount.describe('In the period.'),
  submittedInTotal: nullableCount.describe('Since governance began.'),
  inVoting: nullableCount.describe('Open now.'),
  treasuryWithdrawalsInVoting: nullableCount,
  enacted: nullableCount.describe('In the period.'),
  votingClosed: nullableCount.describe('In the period.'),
  medianEpochsToEnactment: z
    .number()
    .nullable()
    .optional()
    .describe('From submission.'),
  recent: z.array(
    z.object({
      epoch: count,
      submitted: nullableCount,
      inVoting: nullableCount,
      depositsLockedAda: nullableAda,
    }),
  ),
});

const actionsResponse = z.object({
  period,
  chainEpoch: count.nullable(),
  actions: part(
    z.object({
      throughEpoch: count,
      submitted: z.array(
        z.object({ epoch: count, types: z.array(z.object({ count })) }),
      ),
      inVoting: z.array(epochCount),
      keyFigures: z.object({
        submittedInPeriod: count,
        submittedSince507: count,
        inVotingNow: count,
        treasuryWithdrawalsInVotingNow: count,
        enactedInPeriod: count,
        votingClosedInPeriod: count,
        medianEpochsToEnactment: z.number().nonnegative().nullable(),
      }),
    }),
  ),
  depositsLocked: part(z.array(z.object({ epoch: count, amount: lovelace }))),
});

async function readActions(api: PublicFetcher) {
  const raw = await api.get(
    ['analytics', 'governance-actions'],
    actionsResponse,
  );
  const { from, to } = raw.period;
  const actions = readPart(raw.actions);
  const deposits = readPart(raw.depositsLocked);
  const read = actions.data;
  const figures = read?.keyFigures;
  return {
    ...heading(raw, actions, deposits),
    figures: {
      actions: {
        submitted: figures?.submittedInPeriod ?? null,
        submittedInTotal: figures?.submittedSince507 ?? null,
        inVoting: figures?.inVotingNow ?? null,
        treasuryWithdrawalsInVoting:
          figures?.treasuryWithdrawalsInVotingNow ?? null,
        enacted: figures?.enactedInPeriod ?? null,
        votingClosed: figures?.votingClosedInPeriod ?? null,
        // Without an enacted action there is no median, and none is missing.
        medianEpochsToEnactment: figures
          ? (figures.medianEpochsToEnactment ?? undefined)
          : null,
        recent: latestEpochs(Math.min(to, read?.throughEpoch ?? to), from).map(
          (epoch) => {
            const types = at(read?.submitted ?? [], epoch)?.types;
            const locked = at(deposits.data ?? [], epoch);
            return {
              epoch,
              submitted:
                types?.reduce((sum, type) => sum + type.count, 0) ?? null,
              inVoting: at(read?.inVoting ?? [], epoch)?.count ?? null,
              depositsLockedAda: locked ? ada(locked.amount) : null,
            };
          },
        ),
      },
    },
  };
}

const bodies = {
  drep: 'dreps',
  spo: 'stakePools',
  committee: 'committee',
} as const;
type Body = keyof typeof bodies;

const bodyFigure = z
  .object({
    averageTurnoutPercent: nullablePercent,
    actions: count.describe('Closed actions this body could vote on.'),
  })
  .nullable();

const votingBodiesShape = z.object({
  closedActions: nullableCount.describe('In the period.'),
  dreps: bodyFigure,
  stakePools: bodyFigure,
  committee: bodyFigure,
  recentlyClosed: z
    .array(
      z.object({
        actionId: z.string(),
        closedEpoch: count,
        type: z.string(),
        turnoutPercent: z
          .object({
            dreps: nullablePercent.optional(),
            stakePools: nullablePercent.optional(),
            committee: nullablePercent.optional(),
          })
          .describe('Without the bodies that had no vote on it.'),
      }),
    )
    .nullable(),
});

const POOLS_UNAVAILABLE = 'complete_pool_snapshot_unavailable';

const votingBodiesResponse = z.object({
  period,
  chainEpoch: count,
  closedActions: count.nullable(),
  turnout: series(
    z.object({
      actionId: z.string(),
      closedEpoch: count,
      type: z.string(),
      body: z.enum(['drep', 'spo', 'committee']),
      turnout: percent.nullable(),
      reasons: z.array(z.string()),
    }),
  ),
  coverage: z.object({ poolSnapshotsFromEpoch: count.nullable() }),
});

async function readVotingBodies(api: PublicFetcher) {
  const raw = await api.get(
    ['analytics', 'voting-bodies'],
    votingBodiesResponse,
  );
  const { turnout } = raw;
  const known = turnout.status !== 'unavailable';
  const last = Math.min(raw.period.to, turnout.latestEpoch ?? -1);
  const points = turnout.points.filter(
    ({ closedEpoch }) => closedEpoch >= raw.period.from && closedEpoch <= last,
  );
  const poolsMissing =
    raw.coverage.poolSnapshotsFromEpoch === null ||
    turnout.points.some(
      ({ body, reasons }) =>
        body === 'spo' && reasons.includes(POOLS_UNAVAILABLE),
    );
  const figure = (body: Body) => {
    if (!known) return null;
    const values = points
      .filter((point) => point.body === body)
      .map((point) => point.turnout);
    const read = values.filter((value) => value !== null);
    const usable =
      read.length > 0 &&
      read.length === values.length &&
      !(body === 'spo' && poolsMissing);
    return {
      averageTurnoutPercent: usable
        ? oneDecimal(read.reduce((sum, one) => sum + one, 0) / read.length)
        : null,
      actions: values.length,
    };
  };
  const newestFirst = [...points].sort((a, b) => b.closedEpoch - a.closedEpoch);
  const ids = [...new Set(newestFirst.map(({ actionId }) => actionId))];
  return {
    ...heading(raw, turnout),
    figures: {
      votingBodies: {
        closedActions: raw.closedActions,
        dreps: figure('drep'),
        stakePools: figure('spo'),
        committee: figure('committee'),
        recentlyClosed: known
          ? ids.slice(0, RECENT).map((actionId) => {
              const votes = points.filter((one) => one.actionId === actionId);
              return {
                actionId,
                closedEpoch: votes[0].closedEpoch,
                type: votes[0].type,
                turnoutPercent: Object.fromEntries(
                  votes.map(({ body, turnout: share }) => [
                    bodies[body],
                    body === 'spo' && poolsMissing ? null : rounded(share),
                  ]),
                ),
              };
            })
          : null,
      },
    },
  };
}

const treasuryShape = z.object({
  balanceAda: nullableAda,
  changeAda: nullableAda.describe('Over the period.'),
  withdrawnAda: nullableAda.describe('Enacted in the period.'),
  withdrawals: nullableCount,
  donatedAda: nullableAda.describe('In the period.'),
  donationsComplete: z
    .boolean()
    .optional()
    .describe('False when some donations may be missing.'),
  recent: z.array(
    z.object({
      epoch: count,
      balanceAda: nullableAda,
      reservesAda: nullableAda,
      withdrawnAda: nullableAda,
    }),
  ),
});

const treasuryResponse = z.object({
  period,
  chainEpoch: count.nullable(),
  pots: part(
    z.array(z.object({ epoch: count, balance: lovelace, reserves: lovelace })),
  ),
  donations: part(
    z.object({ series: z.array(z.object({ amount: lovelace })) }),
  ),
  withdrawals: part(
    z.object({
      series: z.array(z.object({ epoch: count, amount: lovelace })),
      period: z.object({ amount: lovelace, count }),
    }),
  ),
});

async function readTreasury(api: PublicFetcher) {
  const raw = await api.get(['analytics', 'treasury'], treasuryResponse);
  const { from, to } = raw.period;
  const potsPart = readPart(raw.pots);
  const withdrawals = readPart(raw.withdrawals);
  const donations = readPart(raw.donations);
  const pots = potsPart.data ?? [];
  const balance = at(pots, to)?.balance;
  const firstBalance = at(pots, from)?.balance;
  // As on the page: a total of withdrawals that may miss some is not given,
  // and one of donations is given and marked.
  const withdrawn = withdrawals.complete ? withdrawals.data : null;
  const gifts = donations.data?.series;
  const donated =
    gifts && (donations.complete || gifts.length > 0)
      ? gifts.reduce((sum, { amount }) => sum + amount, BigInt(0))
      : null;
  return {
    ...heading(raw, potsPart, donations, withdrawals),
    figures: {
      treasury: {
        balanceAda: balance === undefined ? null : ada(balance),
        changeAda:
          balance === undefined || firstBalance === undefined
            ? null
            : ada(balance - firstBalance),
        withdrawnAda: withdrawn ? ada(withdrawn.period.amount) : null,
        withdrawals: withdrawn ? withdrawn.period.count : null,
        donatedAda: donated === null ? null : ada(donated),
        donationsComplete: donated === null ? undefined : donations.complete,
        recent: latestEpochs(to, from).map((epoch) => {
          const pot = at(pots, epoch);
          const paid = at(withdrawn?.series ?? [], epoch);
          return {
            epoch,
            balanceAda: pot ? ada(pot.balance) : null,
            reservesAda: pot ? ada(pot.reserves) : null,
            withdrawnAda: paid ? ada(paid.amount) : null,
          };
        }),
      },
    },
  };
}

/** Page of each topic, and how its figures are read. */
const topics = {
  delegation: { page: ['analytics', 'delegation'], read: readDelegation },
  dreps: { page: ['analytics', 'dreps'], read: readDReps },
  actions: { page: ['analytics', 'governance-actions'], read: readActions },
  voting_bodies: {
    page: ['analytics', 'voting-bodies'],
    read: readVotingBodies,
  },
  treasury: { page: ['analytics'], read: readTreasury },
} as const;

/** True when a topic has no headline figure at all, so nothing was read. */
const nothingRead = (figures: Record<string, unknown>) =>
  Object.entries(figures).every(
    ([name, value]) =>
      name === 'recent' ||
      name === 'now' ||
      value === null ||
      value === undefined,
  );

export const getGovernanceStats = defineTool({
  name: 'get_governance_stats',
  description:
    'Gives the headline figures of Cardano governance on one topic, with the latest epochs: delegation, dreps (numbers, voting power, turnout), actions, voting_bodies (turnout of DReps, stake pools and the committee) or treasury. Figures "in the period" cover the epochs in period, about a year on mainnet. Null means that a figure is not available, never zero.',
  annotations: { readOnly: true, untrustedContent: false },
  input: z.object({
    topic: z.enum(Object.keys(topics) as (keyof typeof topics)[]),
  }),
  output: z.object({
    url: pageUrlSchema,
    epoch: count.optional().describe('The current Cardano epoch.'),
    updatedAt: z.string().optional(),
    period: z.object({ from: count, to: count }).describe('Epochs.'),
    delegation: delegationShape.optional(),
    dreps: drepsShape.optional(),
    actions: actionsShape.optional(),
    votingBodies: votingBodiesShape.optional(),
    treasury: treasuryShape.optional(),
  }),
  async read({ topic }, api) {
    const answer = await topics[topic].read(api);
    if (Object.values(answer.figures).every(nothingRead))
      throw new ToolError('unavailable');
    return answer;
  },
  project: ({ figures, ...raw }, { input, pageUrl }) => ({
    url: pageUrl(...topics[input.topic].page),
    ...raw,
    ...figures,
  }),
});
