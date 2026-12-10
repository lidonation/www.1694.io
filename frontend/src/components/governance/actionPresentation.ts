import type { BadgeMark, StatusKind } from '@/components/ui/feedback.types';
import type { actionStatuses, actionTypes } from '@/lib/governanceActionParams';

type ActionType = (typeof actionTypes)[number];
type ActionStatus = (typeof actionStatuses)[number];

// URL action types map to governanceReference.type.* message keys.
export const actionTypeKeys = {
  'treasury-withdrawal': 'treasury_withdrawals',
  'parameter-change': 'parameter_change',
  'hard-fork': 'hard_fork_initiation',
  'committee-update': 'new_committee',
  'new-constitution': 'new_constitution',
  'no-confidence': 'no_confidence',
  info: 'info_action',
} as const satisfies Record<ActionType, string>;

export const actionStatusBadges: Record<
  ActionStatus,
  { kind: StatusKind; mark: BadgeMark }
> = {
  voting: { kind: 'info', mark: 'ring' },
  // Voting closed; the outcome is not on chain yet.
  pending: { kind: 'warning', mark: 'ring' },
  ratified: { kind: 'success', mark: 'dot' },
  enacted: { kind: 'success', mark: 'dot' },
  expired: { kind: 'neutral', mark: 'dash' },
  dropped: { kind: 'neutral', mark: 'square' },
};
