import { Logger } from '@nestjs/common';
import {
  mapBounded,
  type ActionList,
  type GatewayActions,
} from '../governance/gateway-actions';
import { gatewayFailureReason } from '../governance/gateway-failure';
import type { GatewayTally, GatewayVotes } from '../governance/gateway-votes';
import { isoDate } from '../governance-actions/governance-action-freshness';
import type {
  ActionTurnoutPoint,
  DRepTurnoutSeries,
  EpochPeriod,
} from './drep-analytics.types';
import { closedEpoch } from './voting-bodies-analytics.service';

const source = 'Cardano gateway / proposal tallies';
const windowEpochs = 6;
const logger = new Logger('GatewayDRepTurnout');

export async function readGatewayDRepTurnout(
  actions: Pick<GatewayActions, 'listActions'>,
  votes: Pick<GatewayVotes, 'tally'>,
  period: EpochPeriod,
): Promise<DRepTurnoutSeries & { registered: DRepTurnoutSeries }> {
  const ledger: ActionList | null = await actions
    .listActions()
    .catch((error: unknown): null => {
      logger.warn(
        `DRep turnout proposal list unavailable (${gatewayFailureReason(error)})`,
      );
      return null;
    });
  if (!ledger) {
    const unavailable = {
      source,
      status: 'unavailable' as const,
      reason: 'proposal_list_unavailable',
      onRecordFromEpoch: null,
      latestEpoch: null,
      updatedAt: null,
      points: [],
      rollingAverage: [],
    };
    return { ...unavailable, registered: unavailable };
  }
  const closed = ledger.actions.flatMap((action) => {
    const epoch = closedEpoch(action);
    return epoch === null || epoch > ledger.epoch ? [] : [{ action, epoch }];
  });
  const first = closed.reduce<number | null>(
    (earliest, { epoch }) => Math.min(earliest ?? epoch, epoch),
    null,
  );
  const observations = await mapBounded(
    closed
      .filter(
        ({ epoch }) =>
          epoch >= period.from - windowEpochs + 1 && epoch <= period.to,
      )
      .sort(
        (a, b) => a.epoch - b.epoch || a.action.id.localeCompare(b.action.id),
      ),
    async ({ action, epoch }) => {
      const tally: GatewayTally | null = await votes
        .tally(action)
        .catch((): null => null);
      let activePercentage: number | null = null;
      let registeredPercentage: number | null = null;
      const share = (cast: bigint, total: bigint) =>
        total > 0n
          ? Number((cast * 100_000_000n + total / 2n) / total) / 1_000_000
          : null;
      if (
        tally &&
        !tally.open &&
        tally.power_epoch === epoch &&
        tally.drep.lovelace
      ) {
        // Gateway amounts exclude inactive DReps and both automatic options.
        const { yes, no, abstain, not_voted } = tally.drep.lovelace;
        const cast = BigInt(yes) + BigInt(no) + BigInt(abstain);
        const active = cast + BigInt(not_voted);
        activePercentage = share(cast, active);
        const inactive = tally.drep.lovelace.inactive;
        if (inactive !== undefined)
          registeredPercentage = share(cast, active + BigInt(inactive));
      }
      const point = (percentage: number | null): ActionTurnoutPoint => ({
        actionId: action.id,
        closedEpoch: epoch,
        percentage,
        denominator: percentage === null ? 'unavailable' : 'epoch_snapshot',
      });
      return {
        active: point(activePercentage),
        registered: point(registeredPercentage),
      };
    },
  );
  return {
    ...summarize(
      observations.map((point) => point.active),
      period,
      ledger,
      first,
    ),
    registered: summarize(
      observations.map((point) => point.registered),
      period,
      ledger,
      first,
    ),
  };
}

function summarize(
  observations: ActionTurnoutPoint[],
  period: EpochPeriod,
  ledger: ActionList,
  first: number | null,
): DRepTurnoutSeries {
  const byEpoch = new Map<number, ActionTurnoutPoint[]>();
  for (const point of observations) {
    const existing = byEpoch.get(point.closedEpoch);
    if (existing) existing.push(point);
    else byEpoch.set(point.closedEpoch, [point]);
  }
  const rollingAverage: DRepTurnoutSeries['rollingAverage'] = [];
  for (
    let epoch = Math.max(period.from, first ?? Infinity);
    epoch <= Math.min(period.to, ledger.epoch);
    epoch++
  ) {
    const window = Array.from(
      { length: windowEpochs },
      (_, offset) => byEpoch.get(epoch - offset) ?? [],
    ).flat();
    const percentage =
      window.length && window.every((point) => point.percentage !== null)
        ? window.reduce((sum, point) => sum + (point.percentage ?? 0), 0) /
          window.length
        : null;
    rollingAverage.push({
      epoch,
      percentage,
      actionCount: window.length,
      windowEpochs,
      denominator: percentage === null ? 'unavailable' : 'epoch_snapshot',
    });
  }
  const points = observations.filter(
    ({ closedEpoch }) => closedEpoch >= period.from,
  );
  const noTallies =
    observations.length > 0 &&
    points.every(({ percentage }) => percentage === null) &&
    rollingAverage.every(({ percentage }) => percentage === null);
  const partial =
    ledger.epoch < period.to ||
    observations.some(({ percentage }) => percentage === null);
  let status: DRepTurnoutSeries['status'] = 'complete';
  if (noTallies) status = 'unavailable';
  else if (partial) status = 'partial';
  return {
    source,
    status,
    ...(partial ? { reason: 'proposal_tally_gap' } : {}),
    onRecordFromEpoch: first,
    latestEpoch: ledger.epoch,
    updatedAt: isoDate(ledger.updatedAt),
    points,
    rollingAverage,
  };
}
