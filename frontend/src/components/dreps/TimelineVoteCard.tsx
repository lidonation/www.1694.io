'use client';

import { useParams } from 'next/navigation';
import { GovernanceReferenceCompact } from '@/components/governance/GovernanceReferenceCompact';
import { useWallet } from '@/context/globalContext';
import { timelineVoteReference } from '@/lib/governanceReference';
import type { TimelineVoteSource } from '@/lib/governanceReference.types';
import { AddVoteRationale } from './votes/AddVoteRationale';

export function TimelineVoteCard({
  item,
  isVoteOwner = false,
}: {
  item: TimelineVoteSource & {
    id: string | number;
    vote_rationale?: string | null;
  };
  isVoteOwner?: boolean;
}) {
  const { latestEpoch } = useWallet();
  const params = useParams<{ drepid?: string }>();
  const drepId = item.view || params?.drepid;
  const reference = timelineVoteReference(item, latestEpoch);
  const canAddRationale =
    isVoteOwner &&
    !item.vote_rationale &&
    !reference.rationale?.url &&
    reference.found &&
    reference.status === 'voting_open' &&
    ['yes', 'no', 'abstain'].includes(reference.vote);
  const eventId = String(item.id);
  return (
    <div
      id={eventId.startsWith('vote-') ? eventId : `vote-${eventId}`}
      className="w-full min-w-0 scroll-mt-24"
    >
      <GovernanceReferenceCompact
        reference={reference}
        drepId={drepId}
        actions={
          canAddRationale && drepId ? (
            <AddVoteRationale reference={reference} drepId={drepId} />
          ) : null
        }
      />
    </div>
  );
}
