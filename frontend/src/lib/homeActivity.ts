import type { ActivityItem } from '../../types/activity';
import type { TimelineApiEntry } from '../../types/drep-timeline';
import type { GovernanceReference } from './governanceReference.types';
import {
  referenceStatus,
  referenceType,
  referenceVote,
} from './governanceReference';

export function homeTimelineEntry(item: ActivityItem): TimelineApiEntry {
  const amount = item.amountAda?.match(/^(\d+)(?:\.(\d{1,6}))?$/);
  return {
    id: `${item.kind}:${item.id}`,
    type: item.kind === 'vote' ? 'voting_activity' : item.kind,
    timestamp: item.timestamp,
    epochNo: item.epoch ?? undefined,
    title: item.title,
    preview: item.preview,
    ...(item.poll ? { poll: item.poll } : {}),
    ...(item.ballot ? { ballot: item.ballot } : {}),
    ...(item.treasury ? { treasury: item.treasury } : {}),
    ...(item.beforeGovernance
      ? { beforeGovernance: item.beforeGovernance }
      : {}),
    stake_address: item.stakeAddress,
    total_stake: amount
      ? (
          BigInt(amount[1]) * BigInt(1000000) +
          BigInt((amount[2] ?? '').padEnd(6, '0'))
        ).toString()
      : null,
    // Notes use the original ID for their destination, not the list's kind prefix.
    noteId: item.id,
    ...(item.kind === 'treasury_donation'
      ? {
          txHash: item.id,
          donationLovelace: item.donationLovelace,
        }
      : {}),
  };
}

export function homeVoteReference(
  item: ActivityItem,
): GovernanceReference | undefined {
  if (item.kind !== 'vote') return undefined;
  return {
    id: item.action?.id ?? item.id,
    link: { id: item.action?.id ?? item.id },
    found: !!item.action,
    vote: referenceVote(item.vote),
    type: referenceType(item.action?.type),
    status: referenceStatus(item.action?.status),
    title: item.action?.title ?? null,
    openUntilEpoch: null,
    votedAt: item.timestamp,
    votedEpoch: item.epoch,
    voteTxHash: null,
    rationale: item.rationale?.hash
      ? { url: item.rationale.url, hash: item.rationale.hash }
      : null,
  };
}
