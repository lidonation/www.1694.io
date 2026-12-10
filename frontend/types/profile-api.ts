export type CurrentDelegation = {
  kind: 'drep' | 'always_abstain' | 'always_no_confidence' | 'none';
  drep_id: string | null;
  source: 'blockfrost' | 'local_snapshot' | 'unavailable' | 'not_applicable';
};

export type DRepParticipation = {
  participation: number | null;
  total_actions: number | null;
  non_participation: number | null;
  rate: number | null;
  reason:
    | 'unknown_drep'
    | 'automatic_option'
    | 'registration_unavailable'
    | 'no_closed_actions'
    | 'history_unverified'
    | null;
  window: { kind: 'since_registration'; registration_epoch: number | null };
};

export type DRepProfileMetrics = {
  current_epoch: number | null;
  total_voting_power?: number;
  total_delegators?: number;
  previous_epoch: {
    epoch: number | null;
    voting_power?: number;
    live_stake?: number;
    delegators?: number;
  };
  treasury: {
    totals: null | Record<
      'yes' | 'no' | 'abstained_or_not_voted',
      { amount_lovelace: string; count: number }
    >;
    reason:
      'historical_votes_unavailable' | 'automatic_option' | 'retired' | null;
  };
};
