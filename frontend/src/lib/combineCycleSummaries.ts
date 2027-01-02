import type {
  AvailableFigure,
  CycleFigure,
  CycleSummary,
  Returns,
} from '@/services/cycleSummary.types';

type Kind<K extends CycleSummary['kind']> = Extract<CycleSummary, { kind: K }>;

/** Two figures that one total cannot hold. */
class NotAdditive extends Error {}

const counts = (values: number[]) => values.reduce((sum, n) => sum + n, 0);
const lovelace = (values: string[]) =>
  values.reduce((sum, n) => sum + BigInt(n), BigInt(0)).toString();

function total<T>(
  figures: CycleFigure<T>[],
  add: (values: T[]) => T,
): CycleFigure<T> {
  const [first] = figures;
  const known = figures.filter((f): f is AvailableFigure<T> => 'value' in f);
  if (!known.length) {
    const sameGap = figures.every(
      (f) =>
        f.state === first.state &&
        f.state !== 'failed' &&
        'reason' in f &&
        'reason' in first &&
        f.reason === first.reason,
    );
    if (sameGap) return first;
    throw new NotAdditive();
  }
  const [{ state, source }] = known;
  const sameRead = known.every(
    (f) =>
      f.state === state &&
      f.source.name === source.name &&
      f.source.url === source.url &&
      f.source.readAt.slice(0, 10) === source.readAt.slice(0, 10),
  );
  if (known.length < figures.length || !sameRead) throw new NotAdditive();
  return { state, source, value: add(known.map((f) => f.value)) };
}

/** Adds each named part of figures that hold several. */
const byPart =
  <K extends string, V>(keys: readonly K[], add: (values: V[]) => V) =>
  (values: Record<K, V>[]) =>
    Object.fromEntries(
      keys.map((key) => [key, add(values.map((value) => value[key]))]),
    ) as Record<K, V>;

function returns(values: Returns[]): Returns {
  const transactions = values.flatMap((value) => value.transactions);
  if (new Set(transactions.map((t) => t.txId)).size !== transactions.length)
    throw new NotAdditive();
  return {
    amount: lovelace(values.map((value) => value.amount)),
    scanned: [...new Set(values.map((value) => value.scanned))].join(' '),
    transactions,
  };
}

function closedCards(
  cards: Kind<'closed-per-proposal'>['cards'][],
): Kind<'closed-per-proposal'>['cards'] {
  const chain = cards.map((c) => c.reachedChain);
  const money = cards.map((c) => c.awardedAndDistributed);
  return {
    reachedChain: {
      linked: total(
        chain.map((c) => c.linked),
        counts,
      ),
      submitted: total(
        chain.map((c) => c.submitted),
        counts,
      ),
    },
    governanceOutcome: total(
      cards.map((c) => c.governanceOutcome),
      byPart(['enacted', 'notRatified', 'inVoting'], counts),
    ),
    awardedAndDistributed: {
      awarded: total(
        money.map((c) => c.awarded),
        lovelace,
      ),
      paid: total(
        money.map((c) => c.paid),
        lovelace,
      ),
      distribution: total(
        money.map((c) => c.distribution),
        byPart(
          ['paid', 'scheduled', 'paused', 'cancelled', 'unmatched'],
          lovelace,
        ),
      ),
    },
    returnedToTreasury: total(
      cards.map((c) => c.returnedToTreasury),
      returns,
    ),
  };
}

function add(summaries: CycleSummary[]): CycleSummary {
  const [first] = summaries;
  const compared = summaries.flatMap((summary) => summary.bySource);
  // A group's own report covers one cycle, so a total has nothing to compare.
  if (
    compared.some(
      (row) =>
        row.reports.length || row.reportState !== compared[0].reportState,
    )
  )
    throw new NotAdditive();
  const base = {
    group: first.group,
    cycle: summaries.map((summary) => summary.cycle).join(','),
    series: {},
    bySource: [],
  };
  const closed = summaries.filter((s) => s.kind === 'closed-per-proposal');
  if (closed.length === summaries.length)
    return {
      ...base,
      kind: 'closed-per-proposal',
      cards: closedCards(closed.map((s) => s.cards)),
    };
  const records = summaries.filter((s) => s.kind === 'historical-record');
  const pots = new Set(records.map((s) => s.cards.pot));
  if (records.length !== summaries.length || pots.size !== 1)
    throw new NotAdditive();
  return {
    ...base,
    kind: 'historical-record',
    cards: {
      pot: records[0].cards.pot,
      paid: total(
        records.map((s) => s.cards.paid),
        lovelace,
      ),
      withdrawals: total(
        records.map((s) => s.cards.withdrawals),
        counts,
      ),
    },
  };
}

/**
 * One summary for several cycles of a group, or null when their figures cannot
 * be added truthfully. The rules are in docs/specs/multi-cycle-selection.md.
 */
export function combineCycleSummaries(
  summaries: CycleSummary[],
): CycleSummary | null {
  if (!summaries.length) return null;
  try {
    return add(summaries);
  } catch (error) {
    if (error instanceof NotAdditive) return null;
    throw error;
  }
}
