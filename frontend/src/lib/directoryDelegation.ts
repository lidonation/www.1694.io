import type { currentDelegation } from '../../types/api';
import { isVotingOptionView } from './drepDisplay';

function credential(value: string | null | undefined): string | null {
  return value && /^(?:[0-9a-f]{2})?[0-9a-f]{56}$/i.test(value)
    ? value.slice(-56).toLowerCase()
    : null;
}

/** Key-hash and script-hash DReps can share 28 bytes; only compare known kinds. */
function sameKind(
  hasScript: boolean | null,
  type: string | undefined,
): boolean {
  if (hasScript === null || (type !== 'scripted' && type !== 'drep'))
    return true;
  return hasScript === (type === 'scripted');
}

export function matchesDirectoryDelegation(
  delegation: currentDelegation | undefined,
  row: { view: string; chainId?: string | null; type?: string },
): boolean {
  if (!delegation) return false;
  if (isVotingOptionView(delegation.drep_view))
    return delegation.drep_view === row.view;
  if (isVotingOptionView(row.view)) return false;
  const delegatedCredential = credential(delegation.drep_raw);
  return (
    !!delegatedCredential &&
    delegatedCredential === credential(row.chainId) &&
    sameKind(delegation.has_script, row.type)
  );
}
