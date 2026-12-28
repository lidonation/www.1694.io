import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import {
  addParts,
  CYCLE_CONTRACTS,
  partsTotal,
  paysAdaOnly,
  projectAda,
} from '../treasury-contracts/action-distribution';
import {
  chainSource,
  combineReadings,
  contractFigures,
  flowOf,
  LOVELACE,
  readingOf,
  readingReason,
} from '../treasury-contracts/contract-figures';
import {
  readTreasuryRecord,
  type TreasuryRecord,
} from '../treasury-contracts/treasury-record.reader';
import { measured, notImported, notPublished } from './cycle-summary-evidence';
import type {
  ContractDistribution,
  CycleFigure,
  FigureSource,
  Lovelace,
  Returns,
  VendorContractFigures,
  VendorContractReader,
} from './cycle-summary.contract';

const NONE = 'No treasury contract is matched to this cycle.';

/** A cycle's payments and returns, as the queue last read them from the chain (#870). */
@Injectable()
export class ChainVendorContracts implements VendorContractReader {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  async read(
    group: string,
    cycle: string,
    awarded: Lovelace | null,
  ): Promise<VendorContractFigures> {
    const actions = await this.db.query<{ action_id: string }[]>(
      'SELECT action_id FROM funding_cycle_actions WHERE group_slug=$1 AND cycle_slug=$2',
      [group, cycle],
    );
    const refs = actions.map(({ action_id }) => action_id);
    const own = CYCLE_CONTRACTS[`${group}/${cycle}`] ?? [];
    return cycleFigures(
      await readTreasuryRecord(this.db, refs, own),
      refs,
      own,
      awarded,
    );
  }
}

export function cycleFigures(
  record: TreasuryRecord,
  refs: readonly string[],
  own: readonly string[],
  awarded: Lovelace | null,
): VendorContractFigures {
  const ids = [
    ...new Set([
      ...own,
      ...record.matches.flatMap((m) => (m.instanceId ? [m.instanceId] : [])),
    ]),
  ];
  const reading = combineReadings(ids.map((id) => readingOf(record, id)));
  const contracts = own.map((id) => contractFigures(record, id));
  const problem = reading ? readingReason(reading) : NONE;
  if (problem || !reading?.readAt) {
    const figure = notImported(problem ?? NONE);
    return { reading, contracts, distribution: figure, returned: figure };
  }
  const source = chainSource(record, ids, reading.readAt);
  const distribution = distributionOf(record, refs, awarded, source);
  return {
    reading,
    contracts,
    distribution,
    returned: returnsOf(record, own, ids, reading.readAt),
    ...('value' in distribution ? paymentsOf(record, source) : {}),
  };
}

function distributionOf(
  record: TreasuryRecord,
  refs: readonly string[],
  awarded: Lovelace | null,
  source: FigureSource,
): CycleFigure<ContractDistribution> {
  if (awarded === null)
    return notImported('The enacted withdrawal total has not been imported.');
  const matched = new Set(
    record.matches
      .filter((m) => m.tracking === 'project')
      .map((m) => `${m.instanceId} ${m.projectId}`),
  );
  if (!matched.size)
    return notPublished(
      'These contracts pay no vendor projects. What they sent out directly is a figure of its own.',
      source,
    );
  const found = new Set(
    record.projects.map((p) => `${p.instanceId} ${p.projectId}`),
  );
  if (found.size !== matched.size || record.projects.length !== found.size)
    return notImported('A matched project was not found in its contract.');
  if (record.sharing.some((s) => !refs.includes(s.ref)))
    return notPublished(
      'A project of this cycle also pays for an action outside it.',
      source,
    );
  if (!record.projects.every(paysAdaOnly))
    return notPublished(
      'Some projects of this cycle are paid in stablecoins, so there is no complete amount in ada.',
      source,
    );
  // Each project once, however many actions it pays for.
  const parts = addParts(record.projects.map(projectAda));
  const unmatched = BigInt(awarded) - partsTotal(parts);
  if (unmatched < 0n)
    return notPublished(
      'The matched projects hold more than this cycle was awarded.',
      source,
    );
  const text = (value: bigint) => value.toString();
  return measured(
    {
      paid: text(parts.paid),
      scheduled: text(parts.scheduled),
      paused: text(parts.paused),
      cancelled: text(parts.cancelled),
      unmatched: text(unmatched),
    },
    source,
  );
}

function paymentsOf(
  record: TreasuryRecord,
  source: FigureSource,
): Pick<VendorContractFigures, 'withdrawalsByMonth' | 'milestones'> {
  const months = new Map<string, bigint>();
  for (const { month, lovelace } of record.projects.flatMap(
    (p) => p.paidByMonth,
  ))
    months.set(month, (months.get(month) ?? 0n) + BigInt(lovelace));
  return {
    ...(months.size
      ? {
          withdrawalsByMonth: measured(
            [...months]
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([month, amount]) => ({ month, amount: amount.toString() })),
            source,
          ),
        }
      : {}),
    milestones: measured(
      record.projects.flatMap((p) =>
        p.milestones
          .filter(
            ({ asset, state }) =>
              asset === LOVELACE &&
              state !== 'cancelled' &&
              state !== 'replaced',
          )
          .map(({ position, label, amount, state }) => ({
            position,
            label: label ?? String(position),
            amount,
            withdrawn: state === 'paid',
          })),
      ),
      source,
    ),
  };
}

function returnsOf(
  record: TreasuryRecord,
  own: readonly string[],
  ids: readonly string[],
  readAt: string,
): CycleFigure<Returns> {
  // What a contract of another cycle returned stays with that cycle.
  const held = own.length ? own : ids;
  const source = chainSource(record, held, readAt);
  const contracts = record.contracts.filter((c) => held.includes(c.instanceId));
  const amount = contracts.reduce(
    (sum, c) => sum + flowOf(c.flows, 'returned'),
    0n,
  );
  if (amount && !own.length)
    return notPublished(
      'Returns leave a treasury contract that other cycles share, so the chain does not say which cycle they belong to.',
      source,
    );
  return measured(
    {
      amount: amount.toString(),
      scanned:
        contracts.length === 1
          ? 'Every transaction of the treasury contract that holds this cycle’s money.'
          : `Every transaction of the ${contracts.length} treasury contracts that hold this cycle’s money.`,
      transactions: contracts
        .flatMap((c) => c.returns)
        .map(({ txHash, time, lovelace }) => ({
          txId: txHash,
          date: new Date(time).toISOString(),
          amount: lovelace,
        }))
        .sort((a, b) => a.date.localeCompare(b.date)),
    },
    source,
  );
}
