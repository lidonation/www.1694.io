'use client';

import { useQuery } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import type { GovernanceSession } from '@/auth/governanceSession';
import {
  canonicalGovernanceActionId,
  governanceActionRef,
} from '@/lib/governanceActionId';
import type { GovernanceActionDetailRecord } from '@/services/requests/governanceActionDetail.contract';
import { getGovernanceActionVotes } from '@/services/requests/governanceActions';
import { getCommitteeReview } from '@/services/requests/committeeReview';
import { getActionReview, type Choice } from '@/services/requests/votingCenter';
import {
  useAccountBoundSession,
  votingCenterKey,
} from '@/components/votingCenter/useVotingCenter';
import { actionTypeKeys } from './actionPresentation';

type ActionType = GovernanceActionDetailRecord['type'];
type VoterRole = 'drep' | 'spo' | 'committee';
type CardProps = {
  actionId: string;
  actionType: ActionType;
  role?: VoterRole;
  bodies: readonly VoterRole[];
  vote?: Choice | null;
};

export function VotingCenterCard({
  actionId,
  actionType,
  role,
  bodies,
  vote,
}: CardProps) {
  const t = useTranslations('governanceReference.votingCenter');
  const types = useTranslations('governanceReference.type');
  const names = useTranslations('governanceActionDetail.body');
  const choices = useTranslations('votingCenter.choice');
  const locale = useLocale();
  if (!role || !bodies.length) return null;
  if (!bodies.includes(role)) {
    const action = actionType ?? 'unknown';
    let actionName = types('unknown');
    if (action === 'treasury-withdrawal') {
      actionName = t('treasuryWithdrawals');
    } else if (action !== 'unknown') {
      actionName = types(actionTypeKeys[action]);
    }
    const deciding = new Intl.ListFormat(locale, {
      style: 'long',
      type: 'conjunction',
    }).format(bodies.map((body) => names(body)));
    return (
      <div
        className="border-border-subtle bg-surface-sunken rounded-large gap-space-2 p-space-4 grid border"
        data-voting-center-notice
      >
        <p className="type-body-strong">
          {t(`ineligible.${role}`, { action: actionName })}
        </p>
        <p className="type-body-small text-text-secondary">
          {t('deciding', { bodies: deciding })}
        </p>
      </div>
    );
  }
  return (
    <div
      className="border-border-subtle bg-surface-sunken rounded-large gap-space-3 p-space-4 flex flex-wrap items-center justify-between border"
      data-voting-center-cta
    >
      <p className="type-body-strong">
        {vote ? t('voted', { choice: choices(vote) }) : t('title')}
      </p>
      <Button variant="secondary" href={`/voting-center/actions/${actionId}`}>
        {t('open')}
      </Button>
    </div>
  );
}

export function VotingCenterCta({
  record,
}: {
  record: GovernanceActionDetailRecord;
}) {
  const { session, stale } = useAccountBoundSession();
  const voter = stale || session.isError ? null : session.data;
  const actionId = canonicalGovernanceActionId(record.id);
  const bodies = record.votes.votingBodies.filter(
    (body) => body !== 'drep' || record.votes.bootstrapPhase !== true,
  );
  if (
    !voter ||
    (voter.role !== 'drep' &&
      voter.role !== 'spo' &&
      voter.role !== 'committee') ||
    !actionId ||
    record.votes.tallyState !== 'open'
  )
    return null;
  const actionRef = governanceActionRef(actionId);
  const props = { actionId, actionType: record.type, role: voter.role, bodies };
  return actionRef && bodies.includes(voter.role) ? (
    <RecordedVotingCard {...props} actionRef={actionRef} voter={voter} />
  ) : (
    <VotingCenterCard {...props} />
  );
}

function RecordedVotingCard({
  voter,
  actionRef,
  ...props
}: CardProps & {
  voter: GovernanceSession;
  actionRef: string;
}) {
  const vote = useQuery({
    queryKey: votingCenterKey(
      voter.credential,
      voter.role,
      'action-cta',
      actionRef,
    ),
    retry: false,
    queryFn: async ({ signal }) => {
      if (voter.role === 'drep')
        return (await getActionReview(actionRef, signal)).vote?.choice ?? null;
      if (voter.role === 'committee') {
        return (
          (await getCommitteeReview(actionRef, signal)).members.find(
            (member) => member.own,
          )?.vote?.choice ?? null
        );
      }
      const page = await getGovernanceActionVotes(
        props.actionId,
        { body: 'pools', q: voter.credential, sort: 'newest', page: 1 },
        { signal },
      );
      return page.kind === 'ok'
        ? (page.data.items.find((row) => row.voterId === voter.credential)
            ?.vote ?? null)
        : null;
    },
  });
  return <VotingCenterCard {...props} vote={vote.isError ? null : vote.data} />;
}
