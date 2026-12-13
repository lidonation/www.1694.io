import { urls } from '@/constants/urls';
import { canonicalActionId } from '@/lib/external/urls';
import type { ActionId } from '@/lib/external/types';
import { getLifecycleStatus } from '@/lib/governanceThresholds';
import { profileTabPath } from '@/lib/profileTabs';
import type { DRepGovActionVote } from '../../types/drep-votes';
import type {
  GovernanceReference,
  ReferenceStatus,
  ReferenceType,
  ReferenceVote,
  TimelineVoteSource,
} from './governanceReference.types';

const AUTOMATIC_ABSTAIN = 'drep_always_abstain';
// The choices the Impact API returns for rows an automatic option counted.
const COUNTED: Record<string, ReferenceVote> = {
  counted_abstain: 'countedAbstain',
  counted_yes: 'countedYes',
  counted_no: 'countedNo',
};

const TYPES: Record<string, ReferenceType> = {
  treasurywithdrawals: 'treasury_withdrawals',
  parameterchange: 'parameter_change',
  hardforkinitiation: 'hard_fork_initiation',
  newcommittee: 'new_committee',
  updatecommittee: 'new_committee',
  newconstitution: 'new_constitution',
  noconfidence: 'no_confidence',
  infoaction: 'info_action',
};

const STATUSES: readonly ReferenceStatus[] = [
  'voting_open',
  'ratified',
  'enacted',
  'expired',
  'dropped',
  'unknown',
];

export function referenceVote(
  vote: string | null | undefined,
  drepView?: string | null,
): ReferenceVote {
  if (drepView === AUTOMATIC_ABSTAIN) return 'countedAbstain';
  const value = vote?.trim().toLowerCase();
  if (value && Object.hasOwn(COUNTED, value)) return COUNTED[value];
  return value === 'yes' || value === 'no' || value === 'abstain'
    ? value
    : 'notVoted';
}

/** An automatic option's choice: counted by the ledger, never cast or dated. */
export function isCountedVote(vote: ReferenceVote): boolean {
  return Object.values(COUNTED).includes(vote);
}

export function referenceType(type: string | null | undefined): ReferenceType {
  const key = type?.toLowerCase().replace(/[^a-z]/g, '') ?? '';
  return Object.hasOwn(TYPES, key) ? TYPES[key] : 'unknown';
}

export function referenceStatus(
  status: string | null | undefined,
): ReferenceStatus {
  return STATUSES.find((known) => known === status) ?? 'unknown';
}

/**
 * The governanceReference message key for an API status when no closing epoch
 * is known: an open action reads "Voting open", never "until epoch {epoch}".
 */
export function referenceStatusLabel(status: string | null | undefined) {
  const known = referenceStatus(status === 'voting' ? 'voting_open' : status);
  return known === 'voting_open'
    ? ('status.votingOpen' as const)
    : (`status.${known}` as const);
}

export function absentVoteKey(status: ReferenceStatus) {
  if (status === 'voting_open') return 'notVotedYet';
  if (status === 'unknown') return 'noVoteRecorded';
  return 'notVoted';
}

export function shortenActionId(id: string): string {
  return id.length <= 34 ? id : `${id.slice(0, 23)}…${id.slice(-10)}`;
}

export function actionAnchorId(id: string): string {
  return `action-${id}`;
}

/** The Votes tab of a DRep, opened at one governance action. */
export function votesTabActionHref(drepId: string, id: string): string {
  return `${profileTabPath(drepId, 'votes')}?action=${encodeURIComponent(id)}#${encodeURIComponent(actionAnchorId(id))}`;
}

function canonicalId(link: ActionId): string {
  try {
    const id = canonicalActionId(link);
    return id.startsWith('gov_action1') ? id : link.id;
  } catch {
    return link.id;
  }
}

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null;

export function drepVoteReference(
  action: DRepGovActionVote,
): GovernanceReference {
  const link = {
    id: action.gov_action_proposal_id || action.proposal_tx_hash,
    txHash: action.proposal_tx_hash,
    index: action.gov_action_proposal_index,
  };
  const vote = referenceVote(action.vote);
  const voted = vote !== 'notVoted';
  return {
    id: canonicalId(link),
    link,
    found: true,
    vote,
    type: referenceType(
      action.governance_type || action.type || action.proposal?.type,
    ),
    status: referenceStatus(action.status),
    openUntilEpoch: action.expiration_epoch ?? null,
    title: text(action.proposal?.title),
    votedAt: voted ? (action.time_voted ?? null) : null,
    votedEpoch: voted ? (action.epoch_no ?? null) : null,
    voteTxHash: voted ? (action.vote_tx_hash ?? action.tx_hash ?? null) : null,
    rationale: voted ? (action.rationale ?? null) : null,
  };
}

function timelineStatus(
  item: TimelineVoteSource,
  currentEpoch: number | null | undefined,
): ReferenceStatus {
  const lifecycle = getLifecycleStatus(item, currentEpoch);
  if (lifecycle !== 'active') return lifecycle;
  return currentEpoch && item.expiration_epoch ? 'voting_open' : 'unknown';
}

export function timelineVoteReference(
  item: TimelineVoteSource,
  currentEpoch: number | null | undefined,
): GovernanceReference {
  const actionTx = item.proposal?.txHash || item.proposal_tx_hash || undefined;
  const index = Number(item.gov_action_proposal_index ?? 0);
  const link: ActionId = {
    id: item.gov_action_proposal_id || actionTx || '',
    txHash: actionTx,
    ...(Number.isInteger(index) && item.gov_action_proposal_index != null
      ? { index }
      : {}),
  };
  const metadata = item.metadata as { body?: { title?: unknown } } | null;
  return {
    id: canonicalId(link),
    link,
    found: item.proposal_tx_hash !== null && item.proposal?.txHash !== null,
    vote: referenceVote(item.vote, item.view),
    type: referenceType(
      item.governance_type ||
        item.proposal?.type ||
        item.description?.tag ||
        item.type,
    ),
    status: timelineStatus(item, currentEpoch),
    openUntilEpoch: item.expiration_epoch ?? null,
    title: text(item.proposal?.title) ?? text(metadata?.body?.title),
    votedAt: item.time_voted ?? null,
    votedEpoch: item.voting_epoch ?? item.epoch_no ?? item.epochNo ?? null,
    voteTxHash: item.vote_tx_hash ?? item.txHash ?? item.tx_hash ?? null,
    rationale: item.rationale ?? null,
  };
}

/** The author's text in a vote rationale file, or null when it holds none we can show. */
export function rationaleText(metadata: unknown): string | null {
  const body =
    metadata && typeof metadata === 'object' && 'body' in metadata
      ? (metadata as { body: unknown }).body
      : metadata;
  let found: unknown = body;
  if (body && typeof body === 'object') {
    const fields = body as Record<string, unknown>;
    found =
      fields.comment ??
      fields.text ??
      fields.rationale ??
      fields.body ??
      fields.content;
  }
  if (found && typeof found === 'object' && '@value' in found)
    found = (found as { '@value': unknown })['@value'];
  return typeof found === 'string' && found.trim()
    ? found.replace(/\\n/g, '\n')
    : null;
}

/** A browser-openable address for a rationale anchor, or null when there is none. */
export function rationaleFileUrl(
  url: string,
  ipfsGateway: string = urls.ipfsGateway,
): string | null {
  const address =
    url.startsWith('ipfs://') && ipfsGateway
      ? `${ipfsGateway.replace(/\/$/, '')}/ipfs/${url.slice(7)}`
      : url;
  try {
    const parsed = new URL(address);
    return ['https:', 'http:'].includes(parsed.protocol) &&
      !parsed.username &&
      !parsed.password
      ? parsed.href
      : null;
  } catch {
    return null;
  }
}
