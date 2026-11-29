export type EpochParams = {
  dvt_motion_no_confidence: string | null;
  dvt_committee_normal: string | null;
  dvt_committee_no_confidence: string | null;
  dvt_update_to_constitution: string | null;
  dvt_hard_fork_initiation: string | null;
  dvt_p_p_network_group: string | null;
  dvt_p_p_economic_group: string | null;
  dvt_p_p_technical_group: string | null;
  dvt_p_p_gov_group: string | null;
  dvt_treasury_withdrawal: string | null;
  pvt_motion_no_confidence: string | null;
  pvt_committee_normal: string | null;
  pvt_committee_no_confidence: string | null;
  pvt_hard_fork_initiation: string | null;
  gov_action_lifetime: number | null;
  [key: string]: unknown;
};

export type LifecycleStatus =
  'ratified' | 'enacted' | 'expired' | 'dropped' | 'active';

export function getLifecycleStatus(
  action: {
    ratified_epoch?: number | null;
    enacted_epoch?: number | null;
    expired_epoch?: number | null;
    dropped_epoch?: number | null;
    expiration_epoch?: number | null;
  },
  currentEpoch?: number | null,
): LifecycleStatus {
  if (action.enacted_epoch) return 'enacted';
  if (action.ratified_epoch) return 'ratified';
  if (action.expired_epoch) return 'expired';
  if (action.dropped_epoch) return 'dropped';
  if (
    action.expiration_epoch &&
    currentEpoch &&
    currentEpoch > action.expiration_epoch
  )
    return 'expired';
  return 'active';
}
