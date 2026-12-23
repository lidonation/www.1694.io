export enum Queues {
  SITEMAP = 'sitemap',
  PROJECT_ACTIVITY = 'project-activity',
  BUDGET_SNAPSHOTS = 'budget-snapshots',
  WALLET_LINK_PROOF = 'wallet-link-proof',
  BUDGET_UPSTREAM_SYNC = 'budget-upstream-sync',
  BUDGET_UPSTREAM_VOTERS = 'budget-upstream-voters',
  TELEGRAM_MESSAGES = 'telegram-messages',
  DISCORD_MESSAGES = 'discord-messages',
  SIGNAL_MESSAGES = 'signal-messages',
  SIGNAL_REPLIES = 'signal-replies',
  SURVEY_PUBLISHER = 'survey-publisher',
  OG_WATCH = 'og-watch',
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
