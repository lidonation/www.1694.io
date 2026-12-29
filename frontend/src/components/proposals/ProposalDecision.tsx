'use client';
import { useSearchParams } from 'next/navigation';
import {
  isNoPollError,
  useProposalPollTally,
} from '@/hooks/useProposalPollTally';
import { supportsPoll } from '@/lib/proposalScope';
import {
  closedUpstreamPoll,
  proposalSourceId,
  type ProposalDetail,
} from '@/lib/proposalDetail';
import { DecisionCard, type PollResult } from './DecisionCard';

export function ProposalDecision({
  id,
  detail,
}: {
  id: string;
  detail: ProposalDetail;
}) {
  const record = detail.record;
  const group = record?.group ?? { name: '', mechanism: undefined };
  const enabled = supportsPoll(group);
  const sourceId = record?.poll?.proposalId ?? proposalSourceId(detail, id);
  // A closed Ekklesia record is the authority; it is not mixed with a 1694 or GovTool tally.
  const upstream = closedUpstreamPoll(record);
  const tally = useProposalPollTally(
    enabled && !upstream ? sourceId : undefined,
  );
  const search = useSearchParams();
  let poll: PollResult = { status: 'loading' };
  if (upstream) poll = { status: 'upstream', poll: upstream };
  else if (!sourceId || isNoPollError(tally.error)) poll = { status: 'none' };
  else if (tally.isError)
    poll = { status: 'failed', retry: () => tally.refetch() };
  else if (tally.data) {
    const inconsistent =
      record &&
      ((record.cycle.state !== 'closed' && tally.data.state === 'final') ||
        (record.cycle.state === 'closed' && tally.data.state === 'live'));
    poll = inconsistent
      ? { status: 'failed', retry: () => tally.refetch() }
      : { status: 'ready', tally: tally.data };
  }
  const isFinal =
    Boolean(upstream) ||
    (poll.status === 'ready' && poll.tally.state === 'final');
  return (
    // A final result stays readable in an old saved copy; a live one does not.
    <div data-offline-text={isFinal ? '' : undefined}>
      <DecisionCard
        group={group}
        figures={record?.roundReportedFigures}
        poll={poll}
        showResponses={enabled && search?.get('view') === 'responses'}
      />
    </div>
  );
}
