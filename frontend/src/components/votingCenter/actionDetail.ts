import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
import { getGovernanceActionDetail } from '@/services/requests/governanceActions';

// Keep background comparisons from occupying every connection on large ballots.
const waiting: Array<() => void> = [];
let available = 4;
async function compare(action: string, signal: AbortSignal) {
  if (available > 0) available--;
  else await new Promise<void>((resolve) => waiting.push(resolve));
  try {
    signal.throwIfAborted();
    return await getGovernanceActionDetail(action, signal);
  } finally {
    const next = waiting.shift();
    if (next) next();
    else available++;
  }
}

/** One cached read of an action, shared by every row of the card. */
export function actionDetail(action: string, background = false) {
  return {
    queryKey: [
      'governance-action-detail',
      canonicalGovernanceActionId(action) ?? action,
    ],
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      background
        ? compare(action, signal)
        : getGovernanceActionDetail(action, signal),
    refetchOnWindowFocus: false,
    retry: false,
    staleTime: 60000,
  };
}
