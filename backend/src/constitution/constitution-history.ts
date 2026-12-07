import { isoDate } from '../governance-actions/governance-action-freshness';
import { canonicalActionId } from '../proposals/proposal-votes.service';
import { indexedConstitution } from './constitution-source';
import type {
  ConstitutionHistory,
  ConstitutionNetwork,
  ConstitutionVersion,
  LedgerConstitution,
} from './constitution.types';

export interface IndexedConstitutionAction {
  tx_hash: string;
  cert_index: number;
  submission_epoch: number | null;
  block_time: Date | null;
  ratified_epoch: number | null;
  enacted_epoch: number | null;
  expiration_epoch: number | null;
  expired_epoch: number | null;
  dropped_epoch: number | null;
  governance_description: unknown;
}

// Both official Conway genesis files currently contain the same constitution.
export const interimConstitution: LedgerConstitution = {
  anchor: {
    url: 'ipfs://bafkreifnwj6zpu3ixa4siz2lndqybyc5wnnt3jkwyutci4e2tmbnj3xrdm',
    hash: 'ca41a91f399259bcefe57f9858e91f6d00e1a38d6d9c63d4052914ea7bd70cb2',
  },
  guardrailsScriptHash:
    'fa24fb305126805cf2164c161d852a0e7330cf988f1fe558cf7d4a64',
};
const genesisEpoch: Record<ConstitutionNetwork, number> = {
  mainnet: 507,
  preview: 646,
};
const mainnetNames = new Map([
  [
    'b368bdad83c727bbfe86425575233fb914eb76d05d89497f7790cf007fd95f52',
    ['2.4', 'Cardano Constitution 2 (v2.4)'],
  ],
  [
    '9fc568bb8ae398ff2e9b1cf7ca459c3648f865338a70248dd753aea175b0d4d4',
    ['2.3', 'Constitution v2.3'],
  ],
  [
    '170379f4c41a1833743837770e5bdb034c089a8edc835174e73a9c5b692676cc',
    ['2.0', 'Constitution v2.0'],
  ],
  [
    '2a61e2f4b63442978140c77a70daab3961b22b12b63b13949a390c097214d1c5',
    ['1.0', 'Cardano Constitution 1 (v1.0)'],
  ],
]);

function indexedStatus(
  row: IndexedConstitutionAction,
): ConstitutionVersion['status'] {
  if (row.enacted_epoch !== null) return 'unknown';
  if (row.expired_epoch !== null || row.dropped_epoch !== null)
    return 'not_ratified';
  return 'proposed';
}

/** A constitution is its document anchor together with its guardrails script. */
function isLedgerConstitution(
  version: ConstitutionVersion,
  ledger: LedgerConstitution,
): boolean {
  return (
    version.anchor?.hash === ledger.anchor.hash &&
    version.guardrailsScriptHash === ledger.guardrailsScriptHash
  );
}

function ledgerStatus(
  ledger: LedgerConstitution | null,
  current: ConstitutionVersion | undefined,
): ConstitutionHistory['ledgerStatus'] {
  if (!ledger) return 'unavailable';
  return current ? 'matched' : 'unmatched';
}

function fromAction(row: IndexedConstitutionAction): ConstitutionVersion {
  const reference = `${row.tx_hash}#${row.cert_index}`;
  const id = canonicalActionId(reference);
  const content = indexedConstitution(row.governance_description);
  return {
    id,
    name:
      row.submission_epoch === null
        ? 'Proposed Constitution'
        : `Constitution proposed in epoch ${row.submission_epoch}`,
    status: indexedStatus(row),
    actionId: id,
    transactionReference: reference,
    submittedEpoch: row.submission_epoch,
    submittedAt: isoDate(row.block_time),
    ratifiedEpoch: row.ratified_epoch,
    enteredForceEpoch: row.enacted_epoch,
    leftForceEpoch: null,
    expiryEpoch: row.expired_epoch ?? row.expiration_epoch,
    droppedEpoch: row.dropped_epoch,
    anchor: content?.anchor ?? null,
    guardrailsScriptHash: content?.guardrailsScriptHash ?? null,
  };
}

export function buildConstitutionHistory(
  network: ConstitutionNetwork,
  rows: IndexedConstitutionAction[],
  ledger: LedgerConstitution | null,
): ConstitutionHistory {
  const versions = rows
    .map(fromAction)
    .sort(
      (a, b) =>
        (b.submittedEpoch ?? -1) - (a.submittedEpoch ?? -1) ||
        (b.submittedAt ?? '').localeCompare(a.submittedAt ?? '') ||
        a.id.localeCompare(b.id),
    );
  const named = new Set<string>();
  if (network === 'mainnet') {
    // Give the friendly URL to an enacted action before an identical resubmission.
    for (const version of [...versions]
      .reverse()
      .sort(
        (a, b) =>
          Number(b.enteredForceEpoch !== null) -
          Number(a.enteredForceEpoch !== null),
      )) {
      const metadata = version.anchor && mainnetNames.get(version.anchor.hash);
      if (!metadata || named.has(metadata[0])) continue;
      [version.id, version.name] = metadata;
      named.add(version.id);
    }
  }
  versions.push({
    ...interimConstitution,
    id: 'interim',
    name: 'Interim Constitution',
    status: 'unknown',
    actionId: null,
    transactionReference: null,
    submittedEpoch: null,
    submittedAt: null,
    ratifiedEpoch: null,
    enteredForceEpoch: genesisEpoch[network],
    leftForceEpoch: null,
    expiryEpoch: null,
    droppedEpoch: null,
  });
  const enacted = versions
    .filter((v) => v.enteredForceEpoch !== null)
    .sort((a, b) => (a.enteredForceEpoch ?? 0) - (b.enteredForceEpoch ?? 0));
  const current = ledger
    ? (enacted.findLast((v) => isLedgerConstitution(v, ledger)) ??
      versions.find(
        (v) => v.status === 'proposed' && isLedgerConstitution(v, ledger),
      ))
    : undefined;
  for (let i = 0; i + 1 < enacted.length; i++) {
    const version = enacted[i];
    const nextEpoch = enacted[i + 1].enteredForceEpoch;
    if (nextEpoch !== null && nextEpoch > (version.enteredForceEpoch ?? 0)) {
      version.status = 'replaced';
      version.leftForceEpoch = nextEpoch - 1;
    }
  }
  if (current && ledger) {
    current.status = 'in_force';
    current.leftForceEpoch = null;
    current.anchor = ledger.anchor;
  }
  return {
    network,
    ledgerStatus: ledgerStatus(ledger, current),
    inForceVersionId: current?.id ?? null,
    ledgerConstitution: ledger,
    versions,
  };
}
