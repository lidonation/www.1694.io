'use client';
import { useSearchParams } from 'next/navigation';
import {
  isNoPollError,
  useProposalPollTally,
} from '@/hooks/useProposalPollTally';
import { supportsPoll } from '@/lib/proposalScope';
import { proposalSourceId, type ProposalDetail } from '@/lib/proposalDetail';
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
  const tally = useProposalPollTally(
    enabled && !record?.historicalPoll ? sourceId : undefined,
  );
  const search = useSearchParams();
  let poll: PollResult = { status: 'loading' };
  if (record?.historicalPoll)
    poll = { status: 'not-imported', summary: record.historicalPoll };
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
  return (
    <DecisionCard
      group={group}
      figures={record?.roundReportedFigures}
      poll={poll}
      showResponses={enabled && search?.get('view') === 'responses'}
    />
  );
}
