import type { ProposalFigure } from '../actions-proposals/proposal-list.contract';
import type withdrawalFile from '../treasury-matches/data/mir-withdrawals-2026-12-31.json';
import type groupFile from './data/mir-withdrawals-group-2026-12-31.json';
import type { FundingCatalogue } from './funding-groups.schema';
import { validateCatalogue } from './funding-groups.seed';

type Withdrawals = Pick<
  typeof withdrawalFile,
  'readOn' | 'source' | 'genesisKeys' | 'entries'
>;
type Entry = Withdrawals['entries'][number];

const steps = [
  {
    position: 1,
    key: 'signed',
    label: 'Signed by genesis keys',
    where: 'on-chain',
    detail:
      'At least five of the seven genesis keys signed each transaction. There was no governance vote.',
  },
  {
    position: 2,
    key: 'paid',
    label: 'Paid to reward accounts',
    where: 'on-chain',
    detail:
      'The ledger paid at the end of the epoch, so the money could be spent from the next one.',
  },
];
const notApplicable = (reason: string): ProposalFigure => ({
  availability: 'not applicable',
  reason,
});

/** A neutral title. A confirmed purpose replaces it when the record is read. */
function titleOf({ id, kind, epoch }: Entry) {
  if (id === 'mir-reserves-298-transfer')
    return `Payments to six wallets, epoch ${epoch}`;
  return `${kind === 'transfer' ? 'Transfer' : 'Small payments'}, epoch ${epoch}`;
}

function rowOf(
  { id, ...withdrawal }: Entry,
  { genesisKeys, source, readOn }: Withdrawals,
) {
  const holders = new Map(
    genesisKeys.map(({ hash, holder }) => [hash, holder]),
  );
  return {
    id,
    kind: 'award',
    title: titleOf({ id, ...withdrawal }),
    vendor: null,
    requested: notApplicable(
      'Nobody asked for a MIR withdrawal in a proposal.',
    ),
    awarded: notApplicable('No vote awarded a MIR withdrawal.'),
    paid: notApplicable('The amounts are in the record of the withdrawal.'),
    reachedSteps: ['signed', 'paid'],
    statusEvidence: { mark: 'verified', note: 'Read from the chain.' },
    action: null,
    recipientAddress: null,
    distributionTransaction: null,
    filters: { pot: [withdrawal.pot] },
    poll: null,
    updatedAt: null,
    mirWithdrawal: {
      ...withdrawal,
      test: 'test' in withdrawal && withdrawal.test === true,
      wallets: ('wallets' in withdrawal && withdrawal.wallets) || [],
      signedBy: withdrawal.signedBy.map((key) => ({
        key,
        holder: holders.get(key) ?? null,
      })),
      source: { name: 'Koios public API', url: source, readAt: readOn },
    },
  };
}

/** The group, with one cycle for each year and one for the reserves, checked like every other. */
export function mirWithdrawalCatalogue(
  { group, cycles }: typeof groupFile,
  withdrawals: Withdrawals,
): FundingCatalogue {
  const listed = cycles.map(({ years, pot, ...cycle }, position) => {
    const entries = withdrawals.entries.filter(
      (entry) =>
        entry.pot === pot &&
        years.includes(Number(entry.transactions?.[0]?.time.slice(0, 4))),
    );
    const days = entries
      .flatMap((entry) =>
        entry.transactions.map(({ time }) => time.slice(0, 10)),
      )
      .sort();
    return {
      ...cycle,
      groupSlug: group.slug,
      position,
      round: 'record',
      state: 'closed',
      startDate: days[0],
      endDate: days.at(-1),
      dateMeaning: 'The days of the first and the last payment.',
      stale: false,
      steps,
      pollThreshold: null,
      mandateActionId: null,
      actions: [],
      sources: group.sources,
      evidence: [
        {
          path: 'dates',
          mark: 'verified',
          sources: ['koios'],
          note: 'The times of the transactions on the chain.',
        },
      ],
      reportedFigures: [],
      proposalList: {
        readAt: withdrawals.readOn,
        rows: entries.map((entry) => rowOf(entry, withdrawals)),
        submittedNotImported: {
          availability: 'measured',
          value: 0,
          source: {
            name: 'Koios public API',
            url: withdrawals.source,
            readAt: withdrawals.readOn,
          },
          note: 'Every payment that this pot made with MIR certificates in these years is listed.',
        },
      },
    };
  });
  const placed = listed.flatMap((cycle) => cycle.proposalList.rows).length;
  if (placed !== withdrawals.entries.length)
    throw new Error(
      `${withdrawals.entries.length - placed} MIR withdrawals have no transaction or belong to no cycle`,
    );
  return validateCatalogue({ groups: [group], cycles: listed });
}
