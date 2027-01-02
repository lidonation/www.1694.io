import schema from './schema.json';
import type { AppTable } from './schema';

interface Listing {
  /** Column shown as the document title; defaults to the primary key. */
  title?: string;
  /** Columns the CMS never selects: secrets, contact details, and private or unpublished text. */
  withhold?: string[];
  description?: string;
}

const job = ['message', 'content'];

/** Every app-owned table, grouped the way the admin navigation shows it. */
export const groups: Record<string, Record<string, Listing>> = {
  DReps: {
    drep: { description: 'DRep profiles created on this site. On-chain DReps are under External models.' },
    signature: { title: 'drep_bech32', withhold: ['signature', 'signatureKey'], description: 'Wallet sign-ins linked to DRep profiles.' },
    claim_challenge: { title: 'drep_id', withhold: ['id', 'nonce'], description: 'Open DRep profile claim challenges.' },
    drep_site_event: { title: 'event_type' },
    donation_donor_names: { title: 'reference' },
    oauth: { title: 'provider', withhold: ['accessToken', 'refreshToken', 'providerUserId', 'metadata'], description: 'Social accounts linked to a wallet.' },
    ai_provider_connection: { title: 'provider', withhold: ['sealed_key', 'key_hash'] },
  },
  Community: {
    note: { title: 'tag', withhold: ['title', 'content', 'links', 'attachments'], description: 'Notes can be private, so their title and text are withheld.' },
    note_publish_request: { title: 'key' },
    comment: { title: 'voter', withhold: ['content'], description: 'Comments can sit on private notes, so their text is withheld.' },
    reaction: { title: 'voter' },
    attachment: { title: 'publicId', withhold: ['url', 'name', 'originalName', 'objectKey'], description: 'Upload records. Files and file names are withheld because uploads can be private.' },
    upload_event: { title: 'stake_key' },
    upload_object_delete: { withhold: ['object_key'], description: 'Files waiting to be deleted from storage.' },
    interaction_rate_event: { title: 'stakeKey' },
    community_feedback_receipt: { title: 'kind', withhold: ['fingerprint'] },
    community_feedback_contact: { title: 'project', withhold: ['email', 'resend_hash', 'stop_hash', 'verify_hash'] },
    community_feedback_delivery: { title: 'action' },
    community_feedback_quota: { withhold: ['bucket'] },
    translation_volunteer_requests: { title: 'locale', withhold: ['username'] },
    translation_volunteer_quota: { withhold: ['bucket'] },
  },
  Entities: {
    entities: { title: 'slug' },
    entity_details: { title: 'field' },
    entity_detail_changes: { title: 'field', withhold: ['new_value', 'reason'], description: 'Proposed profile changes. The proposed value is withheld because it may never be published.' },
    entity_slugs: { title: 'slug' },
    entity_logos: { title: 'entity_id', withhold: ['object_key'] },
    entity_groups: { title: 'group_slug' },
    entity_dreps: { title: 'drep_id' },
    entity_figures: { title: 'figure' },
    entity_governance_actions: { title: 'action_ref' },
    entity_untied_actions: { title: 'action_ref' },
    entity_tie_requests: { withhold: ['statement'], description: 'What managers asked reviewers for: to tie a governance action, to add work, or to remove a wrong link to an award.' },
    entity_proposals: { title: 'proposal_id' },
    entity_work_items: { title: 'ref', description: 'Repositories, GitHub organisations and leaderboard apps that belong to an entity.' },
    entity_work_links: { title: 'ref', description: 'The awards that paid for a work item, suggested or confirmed.' },
    entity_work_repositories: { title: 'ref', description: "The GitHub repositories that count as an entity's work, worked out every day from the organisations and repositories above." },
    github_repositories: { title: 'name', description: 'A year of commits and versions, the contributors and the forks of each repository, read from GitHub every day. An edit is undone by the next reading.' },
    repository_usage: { title: 'repository_id', description: "How many packages each repository publishes, and when we last read from ecosyste.ms who uses them." },
    repository_dependents: { title: 'name', description: 'Public repositories that use those packages. An edit is undone by the next reading.' },
    github_repository_work: { title: 'repository_id', description: 'Commits of each day for the repositories linked to an enacted treasury withdrawal, read from GitHub every day. An edit is undone by the next reading.' },
    github_work_items: { title: 'title', description: 'Issues, merged pull requests and releases of those repositories. An edit is undone by the next reading.' },
    app_leaderboard_snapshots: { title: 'generated_on', description: 'Each dated set of 30-day and 365-day figures read from the cardano.org leaderboard.' },
    app_leaderboard_figures: { title: 'name', description: 'Transactions and rank of each app in those figures. An edit to the latest set is undone by the next reading.' },
    catalyst_proposals: { title: 'title', description: 'Every Project Catalyst proposal linked to an entity, read from Catalyst Explorer every day. An edit is undone by the next reading.' },
    catalyst_entity_reads: { title: 'entity_slug', description: 'When the Project Catalyst proposals of each entity were last read.' },
    catalyst_entity_proposals: { title: 'proposal_id', description: 'Which entity each Project Catalyst proposal is linked to. A proposal can belong to several entities, so its amount is never added across them.' },
    entity_work_left_out: { title: 'repository', description: 'Repositories an organisation holds that are not counted as its work.' },
    entity_work_not_found: { title: 'work_type', description: 'Entities for which we looked for code or leaderboard apps and found none, with the date and where we looked.' },
    entity_relationships: { title: 'kind', description: 'One entity is the investor, subcontractor, parent or member of another.' },
    people: { title: 'name', description: 'People with a public role at an entity. To remove one, run the removal script with the ID (docs/implementation/915-people-and-relationships.md).' },
    person_roles: { title: 'kind' },
    person_links: { title: 'url' },
    removed_people: { title: 'person_id', description: 'People who were removed: the ID and the date only, so that an import does not bring them back.' },
    entity_records: { title: 'change' },
    entity_imports: { title: 'version' },
    entity_merges: { title: 'entity_id' },
    entity_claims: { title: 'entity_id', withhold: ['code', 'name', 'role', 'email', 'published_code_url', 'note', 'reason', 'end_reason', 'token_hash'], description: 'What a claimant wrote is private to the claimant and the reviewer, so it is withheld.' },
    entity_claim_codes: { title: 'entity_id', withhold: ['code'] },
    entity_claim_rate_event: { title: 'kind' },
    entity_wallet_links: { title: 'action_ref' },
    entity_wallet_link_attempts: { title: 'action_ref', withhold: ['nonce', 'metadata', 'script_cbor'], description: 'The metadata repeats the nonce, so both are withheld.' },
    entity_disputes: { title: 'subject', withhold: ['text', 'email', 'outcome'], description: 'Disputes are reviewed privately, so their text and outcome are withheld.' },
    entity_dispute_reviews: { title: 'reference', withhold: ['outcome'] },
    entity_dispute_rate_events: { withhold: ['bucket'] },
    entity_messages: { title: 'template_key', withhold: ['recipient_email', 'template_values'] },
    entity_review_audit: { title: 'decision', withhold: ['reason'] },
  },
  Funding: {
    funding_groups: { title: 'slug' },
    funding_cycles: { title: 'slug' },
    funding_cycle_actions: { title: 'action_id' },
    funding_directory_identity_previous: { title: 'slug' },
    budget_upstream_source: { title: 'cycle_slug' },
    budget_upstream_proposal: { title: 'ballot_proposal_id' },
    budget_upstream_result: { title: 'ballot_proposal_id' },
    budget_upstream_recertification: { title: 'cycle_slug' },
    budget_upstream_voter_vote: { title: 'drep_id' },
    budget_upstream_alert: { title: 'cycle_slug' },
    budget_cycle_snapshot: {},
    budget_cycle_capture: { title: 'snapshot_id' },
    budget_cycle_close: { title: 'cycle_slug' },
    budget_poll_registry: { title: 'proposal_id' },
    budget_poll_registry_intent: { title: 'proposal_id' },
    budget_poll_registry_response: { title: 'drep_key' },
    budget_poll_result: { title: 'proposal_id' },
    budget_response_weight: { title: 'drep_id' },
    budget_comment_attempt: { title: 'proposal_id' },
    budget_comment_publication: { title: 'proposal_id' },
    treasury_contract: { title: 'treasury_script_hash', description: 'The contracts that received enacted treasury withdrawals. A row without an instance ID is a contract nobody has identified yet, and needs a review. While it has a balance problem, its figures are not shown.' },
    treasury_transaction: { title: 'tx_hash', description: 'Every transaction of the tracked treasury contracts, as read from the chain. The queue reads it again after a rollback.' },
    treasury_contract_movement: { title: 'kind', description: 'What each treasury contract transaction did, for each asset. Worked out from the transactions, so an edit is undone by the next run.' },
    treasury_project: { title: 'project_id', description: 'The vendor projects paid by the treasury contracts, with the names their notes give. Worked out from the transactions.' },
    treasury_milestone: { title: 'label', description: 'The milestones of each vendor project and what became of them. A milestone that pays in two assets has two rows. Worked out from the transactions.' },
    treasury_sundae_reading: { title: 'network', description: "When Sundae's treasury site was last read in full." },
    treasury_sundae_project: { title: 'project_id', description: "The projects on Sundae's treasury site at that reading, with their text and evidence as published there. No figure on the site comes from here." },
    treasury_sundae_difference: { title: 'project_id', description: 'Where Sundae and the chain disagree on what a project was paid. A row with a review note is expected and sends no alert.' },
    treasury_action_matches: { title: 'action_ref', description: 'Which vendor projects, contract or wallet each enacted withdrawal paid, and the vendor. A row without a reviewer is a suggestion and is not published. A vendor without its own reviewer is not published either.' },
    treasury_action_match_changes: { title: 'action_ref', description: 'What each reviewed change to a treasury match replaced, who made it and why. Rows are never edited.' },
    treasury_payment_labels: { title: 'entry_id', description: 'What each treasury payment before governance was for. The newest row of an entry is its label, and the earlier ones are its history. A row without a reviewer is not published.' },
    treasury_kinds_of_work: { title: 'ref', description: 'What most of the money of each treasury project and open request pays for. The newest row with a reviewer is the public kind, and the earlier ones are its history. A row without a reviewer is a suggestion and is not published. Reviewers change a kind on the site, at /review/kinds.' },
  },
  'Voting center': {
    voting_center_ballot: {
      title: 'action', withhold: ['choice', 'rationale', 'rationale_draft', 'rationale_checklist'],
      description: 'Ballots in progress. Choices and rationales are withheld until they are on chain.',
    },
    voting_center_drep_reply: { title: 'action' },
    voting_center_note_quota: { title: 'kind' },
    voting_center_fee_transaction: {
      title: 'tx_hash', withhold: ['unsigned_tx', 'wallet_signers', 'fee_inputs', 'platform_key', 'offline_signer', 'offline_witness', 'wallet_witness'],
    },
    voting_center_team: { title: 'credential' },
    voting_center_team_member: { title: 'subject' },
    voting_center_team_invitation: { title: 'subject', withhold: ['id'] },
    voting_center_team_signer: { title: 'subject', withhold: ['key_hash'] },
    voting_center_team_draft: { title: 'action', withhold: ['snapshot'] },
    voting_center_team_draft_version: { title: 'action', withhold: ['snapshot'] },
    voting_center_team_draft_event: { title: 'action' },
    voting_center_team_signing: { title: 'tx_id', withhold: ['unsigned_tx', 'script_hash', 'funding_key_hash'] },
    voting_center_team_witness: { title: 'tx_id', withhold: ['key_hash', 'witness'] },
    voting_center_team_proof: { title: 'kind', withhold: ['id', 'session_hash', 'identifier', 'message'] },
    survey_answer_progress: { title: 'survey_tx', withhold: ['progress'], description: 'Unfinished survey answers. The answers are withheld.' },
    govtool_session: { withhold: ['id', 'encrypted_state'] },
  },
  Notifications: {
    notification: { title: 'type', withhold: ['title', 'message', 'content'] },
    notification_recipient: { title: 'recipient', withhold: ['credential'] },
    notification_preference: { title: 'event' },
    notification_subscription: { title: 'drep' },
    notification_email_link: { title: 'recipient', withhold: ['address', 'pending_address', 'unsubscribe_id', 'pending_unsubscribe_id', 'token_hash'] },
    notification_email_confirmation: { title: 'recipient', withhold: ['address_hash'] },
    notification_email_block: { title: 'reason', withhold: ['address_hash'] },
    notification_email_job: { title: 'event', withhold: [...job, 'address', 'last_error'] },
    notification_discord_link: { title: 'recipient', withhold: ['user_id', 'state_hash'] },
    notification_discord_job: { title: 'event', withhold: [...job, 'user_id', 'last_error'] },
    notification_telegram_link: { title: 'recipient', withhold: ['chat_id', 'token_hash'] },
    notification_telegram_job: { title: 'event', withhold: [...job, 'chat_id', 'last_error'] },
    notification_signal_link: { title: 'recipient', withhold: ['account_id', 'code_hash'] },
    notification_signal_job: { title: 'event', withhold: [...job, 'account_id', 'last_error'] },
    notification_push_link: { title: 'recipient', withhold: ['subscription_id', 'sealed'] },
    notification_push_job: { title: 'event', withhold: [...job, 'subscription_id', 'last_error'] },
    notification_action_receipt: { title: 'action_id' },
    notification_adder_delivery: {},
    notification_adder_vote: { title: 'action_id' },
    notification_chat_pause: { title: 'channel' },
    notification_drep_delegation_cursor: { title: 'drep_id' },
    notification_drep_epoch_cursor: { title: 'drep_id' },
    notification_vote_watermark: {},
  },
  Governance: {
    committee_member_names: { title: 'name' },
    constitution_texts: { title: 'anchor_url' },
    constitution_comparisons: { title: 'to_hash' },
    delegation_size_bands: {},
    project_activity: {},
  },
  System: {
    runtime_config_revision: { title: 'environment', description: 'Settings revisions the app has received from this CMS.' },
    runtime_config_source: { title: 'environment' },
    og_images: { title: 'object_id' },
    og_image_translations: { title: 'object_id' },
    sitemap_files: { title: 'name' },
    sync_checkpoint: { title: 'worker_id' },
    cardano_request_budget: { title: 'scope' },
    site_event_recovery_checkpoint: { title: 'evidence_set' },
    timeline_figures_revision: {},
  },
};

/** Chain-sync tables (docs/specs/remove-chain-sync.md R6). The gateway serves this data under External models. */
export const chainTables = [
  'dreps', 'drep_delegators', 'drep_timeline_event', 'proposals', 'proposal_metadata', 'proposal_votes',
  'proposal_vote_history', 'proposal_withdrawals', 'governance_epochs', 'sync_state', 'drep_epoch_stake',
  'committee_epoch_states', 'committee_epoch_members', 'governance_stake_epochs', 'governance_stake_epoch_members',
  'delegation_stake_epochs', 'delegator_stake_epochs', 'delegator_stake_epoch_members', 'delegator_stake_change_events',
  'drep_stake_epoch_provenance', 'drep_analytics_epoch', 'delegation_size_epochs', 'treasury_epochs', 'treasury_movements',
  'treasury_history_sync', 'timeline_event_gap', 'timeline_source_coverage', 'timeline_snapshot_observation',
  'voter_chain_history', 'voter_chain_certificate', 'voter_impact_history', 'voter_impact_vote', 'governance_pool_metadata',
  'cardano_sync_run', 'cardano_sync_stage', 'cardano_sync_completion', 'note_key_announcements',
];

/** Migration bookkeeping, not models: TypeORM's ledger and the rows migrations keep so they can be reverted. */
export const migrationTables = ['migrations', 'constitution_retry_1797000700000', 'upload_legacy_note_lists', 'upload_legacy_relations'];

export interface AppColumn { name: string; field: string; type: string }
export interface AppModel {
  slug: string; table: string; group: string; label: string; description?: string;
  title: string; columns: AppColumn[];
  /** Primary-key columns; empty when rows can only be addressed by their physical position. */
  key: string[];
}

const acronyms: Record<string, string> = { drep: 'DRep', oauth: 'OAuth', ai: 'AI', og: 'OG' };
const tables = schema as Record<string, AppTable>;

function model(group: string, table: string, { title, withhold = [], description }: Listing): AppModel {
  const shape = tables[table];
  if (!shape) throw new Error(`App model ${table} is not in schema.json`);
  for (const column of [...withhold, ...title ? [title] : []])
    if (!(column in shape.columns)) throw new Error(`App model ${table} has no column ${column}`);
  if (title && withhold.includes(title)) throw new Error(`App model ${table} uses a withheld column as its title`);
  const columns = Object.entries(shape.columns)
    .filter(([name, type]) => type !== 'bytea' && !withhold.includes(name))
    // `id` is the document id in Payload, which is not always the id column alone.
    .map(([name, type]) => ({ name, type, field: name === 'id' ? 'recordId' : name }));
  const label = table.replaceAll('_', ' ').replace(/\b(?:drep|oauth|ai|og)\b/g, (word) => acronyms[word]);
  return {
    slug: `app-${table.replaceAll('_', '-')}`, table, group, description, columns,
    label: label[0].toUpperCase() + label.slice(1),
    title: title === 'id' || !title ? 'id' : title,
    key: shape.key.every((name) => columns.some((column) => column.name === name)) ? shape.key : [],
  };
}

export const appModels: AppModel[] = Object.entries(groups)
  .flatMap(([group, listings]) => Object.entries(listings).map(([table, listing]) => model(group, table, listing)));

export const appModelsBySlug = new Map(appModels.map((entry) => [entry.slug, entry]));
