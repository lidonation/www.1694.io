import type {
  ConstitutionRowStatus,
  ConstitutionVersion,
} from '@/lib/constitutionHistory';

const kinds = {
  in_force: 'success',
  replaced: 'neutral',
  not_ratified: 'danger',
  proposed: 'neutral',
  unconfirmed: 'neutral',
} as const;

const keys = {
  in_force: 'stInForce',
  replaced: 'stReplaced',
  not_ratified: 'stNotRatified',
  proposed: 'stProposed',
  unconfirmed: 'stUnconfirmed',
} as const;

/** The status badge of spec 13 §4 item 3, shared by the card, the list and the pickers. */
export function versionBadge(
  version: ConstitutionVersion,
  status: ConstitutionRowStatus,
) {
  return {
    kind: kinds[status],
    key:
      version.id === 'interim' && status === 'replaced'
        ? ('stInterim' as const)
        : keys[status],
  };
}
