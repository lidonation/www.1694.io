export enum Queues {
  SITEMAP = 'sitemap',
  PROJECT_ACTIVITY = 'project-activity',
  BUDGET_SNAPSHOTS = 'budget-snapshots',
  WALLET_LINK_PROOF = 'wallet-link-proof',
  BUDGET_UPSTREAM_SYNC = 'budget-upstream-sync',
  BUDGET_UPSTREAM_VOTERS = 'budget-upstream-voters',
  FOLLOWED_VOTE_NOTICES = 'followed-vote-notices',
  DELEGATED_VOTE_NOTICES = 'delegated-vote-notices',
  GOVERNANCE_ACTION_NOTICES = 'governance-action-notices',
  DREP_DELEGATION_NOTICES = 'drep-delegation-notices',
  VOTE_INBOX_NOTICES = 'vote-inbox-notices',
  NOTIFICATION_CLEANUP = 'notification-cleanup',
  SURVEY_PUBLISHER = 'survey-publisher',
  OG_WATCH = 'og-watch',
  ENTITY_MAIL = 'entity-mail',
  FEEDBACK_MAIL = 'feedback-mail',
  FEEDBACK_EXPIRY = 'feedback-expiry',
}

/** Queues that synced chain data; their schedulers are removed on boot. */
export const RETIRED_QUEUES = [
  'stake-sync',
  'governance-sync',
  'proposals-sync',
  'drep-votes-sync',
  'timeline-watcher',
  'treasury-history',
  'delegation-stake-history',
  'committee-state',
  'drep-stake-epoch',
  'delegator-stake-epoch',
  'cip179-index',
] as const;
