import type { Grant } from '@/lib/grantRecord';

export function grantStateKind(state: Grant['status']['state']) {
  if (state === 'complete') return 'success' as const;
  if (state === 'closed') return 'neutral' as const;
  return 'info' as const;
}
