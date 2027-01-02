import {
  OG_CLEANUP_JOB,
  OG_QUEUE,
  OG_RENDER_JOB,
  OG_SWEEP_JOB,
} from '../og-images/queue';
import { Queues } from '../queue.types';

export type QueueInfo = {
  /** The Redis key. Renaming it strands the queue's live jobs and schedules. */
  name: string;
  title: string;
  description: string;
  /** Plain dashboard names, by stored job name. */
  jobs: Record<string, string>;
  /** Its worker registers its own schedules, so the shared scheduler leaves them alone. */
  schedulesItself?: true;
};

/** Every queue this app runs. The scheduler, dashboard and metrics all read this list. */
export const QUEUE_LIST: readonly QueueInfo[] = [
  {
    name: Queues.BUDGET_SNAPSHOTS,
    title: 'Budget snapshots',
    description: 'Publishes the final figures of budget cycles that have ended',
    jobs: { 'budget-snapshots-job': 'Publish final budget figures' },
  },
  {
    name: Queues.BUDGET_UPSTREAM_SYNC,
    title: 'Budget sync',
    description: 'Copies budget cycles and proposals from their source',
    jobs: { 'budget-upstream-sync-job': 'Copy budget cycles and proposals' },
  },
  {
    name: Queues.BUDGET_UPSTREAM_VOTERS,
    title: 'Budget voters',
    description: 'Copies budget votes after each budget sync',
    jobs: { [Queues.BUDGET_UPSTREAM_VOTERS]: 'Copy budget votes' },
  },
  {
    name: Queues.WALLET_LINK_PROOF,
    title: 'Wallet link proofs',
    description: 'Finds the transactions that prove a script wallet link',
    jobs: { 'wallet-link-proof-job': 'Check wallet link transactions' },
  },
  {
    name: Queues.SURVEY_PUBLISHER,
    title: 'Survey publishing',
    description:
      'Publishes action surveys on chain, paid from the platform wallet',
    jobs: { 'survey-publisher-job': 'Publish action surveys' },
  },
  {
    name: OG_QUEUE,
    title: 'Share images',
    description: 'Draws the preview images shown when a page is shared',
    jobs: {
      [OG_RENDER_JOB]: 'Draw a share image',
      [OG_SWEEP_JOB]: 'Queue share images to refresh',
      [OG_CLEANUP_JOB]: 'Clean up replaced share images',
    },
    schedulesItself: true,
  },
  {
    name: Queues.OG_WATCH,
    title: 'Share image watchers',
    description: 'Notices when a share image is out of date and queues it',
    jobs: {
      'og-watch-governance-action': 'Look for changed governance actions',
      'og-watch-survey': 'Look for changed surveys',
      'og-watch-drep': 'Look for changed DRep profiles',
      'og-watch-funded-entity': 'Look for changed funded entities',
    },
  },
  {
    name: Queues.SITEMAP,
    title: 'Sitemap',
    description: 'Builds the list of pages for search engines',
    jobs: { 'sitemap-job': 'Build the sitemap' },
  },
  {
    name: Queues.PROJECT_ACTIVITY,
    title: 'Project activity',
    description: 'Refreshes the figures on the building page',
    jobs: { 'project-activity-job': 'Refresh the building page' },
  },
  {
    name: Queues.GITHUB_ACTIVITY,
    title: 'GitHub activity',
    description: "Reads a year of commits and versions for entities' code",
    jobs: { 'github-activity-job': 'Read GitHub repositories' },
  },
  {
    name: Queues.REPOSITORY_USAGE,
    title: 'Repository usage',
    description: "Reads which projects use the packages of entities' code",
    jobs: { 'repository-usage-job': 'Read who uses the packages' },
  },
  {
    name: Queues.APP_LEADERBOARD,
    title: 'App leaderboard',
    description: 'Reads app transactions and ranks from cardano.org',
    jobs: { 'app-leaderboard-job': 'Read the cardano.org leaderboard' },
  },
  {
    name: Queues.CATALYST_PROPOSALS,
    title: 'Catalyst proposals',
    description:
      'Saves the Project Catalyst proposals of entities from Catalyst Explorer',
    jobs: { 'catalyst-proposals-job': 'Read the linked Catalyst proposals' },
  },
  {
    name: Queues.CONSTITUTION_TEXTS,
    title: 'Constitution texts',
    description:
      'Fetches each constitution and checks it against its on-chain hash',
    jobs: { 'constitution-texts-job': 'Fetch constitution texts' },
  },
  {
    name: Queues.UPLOAD_CLEANUP,
    title: 'Upload clean-up',
    description: 'Deletes unused uploads and their stored files',
    jobs: { 'upload-cleanup-job': 'Delete unused uploads' },
  },
  {
    name: Queues.BUDGET_UPLOAD_RECOVERY,
    title: 'Budget comment images',
    description:
      'Ties images to budget comments whose publishing was interrupted',
    jobs: { 'budget-upload-recovery-job': 'Tie images to published comments' },
  },
  {
    name: Queues.INTERACTION_RATE_CLEANUP,
    title: 'Interaction limits',
    description: 'Removes old records of who responded or reacted',
    jobs: { 'interaction-rate-cleanup-job': 'Remove old rate records' },
  },
  {
    name: Queues.DREP_HANDLES,
    title: 'DRep handles',
    description: 'Refreshes the daily list of DRep handles',
    jobs: { 'drep-handles-job': 'Refresh DRep handles' },
  },
  {
    name: Queues.DREP_NAMES,
    title: 'DRep names',
    description: 'Lists DRep names the chain search is missing',
    jobs: { 'drep-names-job': 'Recover missing DRep names' },
  },
  {
    name: Queues.TREASURY_CACHE,
    title: 'Treasury figures',
    description: 'Reads treasury figures ahead of page visits',
    jobs: { 'treasury-cache-job': 'Read treasury figures' },
  },
  {
    name: Queues.TREASURY_TRACKING,
    title: 'Treasury contracts',
    description: 'Finds treasury contracts and records what they paid',
    jobs: { 'treasury-tracking-job': 'Read treasury contracts' },
  },
  {
    name: Queues.TREASURY_SUNDAE,
    title: 'Sundae treasury site',
    description:
      "Reads Sundae's treasury site and compares its payouts with the chain",
    jobs: { 'treasury-sundae-job': 'Read and compare Sundae' },
  },
  {
    name: Queues.TELEGRAM_MESSAGES,
    title: 'Telegram messages',
    description: 'Sends notifications to linked Telegram chats',
    jobs: { 'telegram-messages-job': 'Send Telegram messages' },
  },
  {
    name: Queues.DISCORD_MESSAGES,
    title: 'Discord messages',
    description: 'Sends notifications to linked Discord accounts',
    jobs: { 'discord-messages-job': 'Send Discord messages' },
  },
  {
    name: Queues.SIGNAL_MESSAGES,
    title: 'Signal messages',
    description: 'Sends notifications to linked Signal accounts',
    jobs: { 'signal-messages-job': 'Send Signal messages' },
  },
  {
    name: Queues.SIGNAL_REPLIES,
    title: 'Signal replies',
    description: 'Links the Signal accounts that sent a link code',
    jobs: { 'signal-replies-job': 'Read Signal replies' },
  },
  {
    name: Queues.EMAIL_MESSAGES,
    title: 'Notification emails',
    description: 'Sends notifications and daily summaries to confirmed emails',
    jobs: { 'email-messages-job': 'Send notification emails' },
  },
  {
    name: Queues.PUSH_MESSAGES,
    title: 'Browser notifications',
    description: 'Sends notifications to connected browsers',
    jobs: { 'push-messages-job': 'Send browser notifications' },
  },
  {
    name: Queues.FOLLOWED_VOTE_NOTICES,
    title: 'Followed DRep votes',
    description: 'Tells people when a DRep they follow votes',
    jobs: { 'followed-vote-notices-job': 'Tell followers about new votes' },
  },
  {
    name: Queues.DELEGATED_VOTE_NOTICES,
    title: 'Delegated DRep votes',
    description: 'Tells delegators when their DRep votes',
    jobs: { 'delegated-vote-notices-job': 'Tell delegators about new votes' },
  },
  {
    name: Queues.DREP_REPLY_NOTICES,
    title: 'DRep replies',
    description: 'Tells delegators when their DRep replies to their answer',
    jobs: { 'drep-reply-notices-job': 'Tell delegators about new replies' },
  },
  {
    name: Queues.GOVERNANCE_ACTION_NOTICES,
    title: 'Action and poll notices',
    description: 'Announces new actions and polls, and actions about to close',
    jobs: { 'governance-action-notices-job': 'Announce actions and polls' },
  },
  {
    name: Queues.DREP_DELEGATION_NOTICES,
    title: 'Delegation notices',
    description: 'Tells DReps when delegators arrive or leave',
    jobs: {
      'drep-delegation-notices-job': 'Tell DReps about delegation changes',
    },
  },
  {
    name: Queues.DREP_EPOCH_REPORTS,
    title: 'Epoch reports',
    description: 'Sends each DRep a report once an epoch has closed',
    jobs: { 'drep-epoch-reports-job': 'Send DReps their epoch report' },
  },
  {
    name: Queues.VOTE_INBOX_NOTICES,
    title: 'Vote notifications',
    description: 'Adds votes to the inbox of signed-in delegators each hour',
    jobs: { 'vote-inbox-notices-job': 'Add new votes to inboxes' },
  },
  {
    name: Queues.NOTIFICATION_CLEANUP,
    title: 'Notification clean-up',
    description:
      'Removes notifications older than 90 days and unconfirmed emails',
    jobs: { 'notification-cleanup-job': 'Remove old notifications' },
  },
  {
    name: Queues.ENTITY_MAIL,
    title: 'Entity emails',
    description: 'Tells entity managers about decisions on their profile',
    jobs: { 'entity-mail-job': 'Send entity emails' },
  },
  {
    name: Queues.FEEDBACK_MAIL,
    title: 'Feedback emails',
    description: 'Sends confirmations and updates to people who left feedback',
    jobs: { 'feedback-mail-job': 'Send feedback emails' },
  },
  {
    name: Queues.FEEDBACK_EXPIRY,
    title: 'Feedback contact clean-up',
    description: 'Deletes feedback contact details that are past their date',
    jobs: { 'feedback-expiry-job': 'Delete expired feedback contacts' },
  },
];
