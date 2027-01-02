'use client';

import { linksCatalyst } from '@/lib/catalystProposals';
import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { cx, focusRing } from '@/components/ui/classes';
import { Link } from '@/navigation';
import { useExternalLinks } from '@/hooks/useExternalLinks';
import { OnlinePart } from '@/components/offline/OnlineOnly';
import { ActionSurveys } from '@/components/surveys/ActionSurveys';
import { useExternalLinkName } from '@/components/ui/ExternalLink';
import { handleCopyText } from '@/lib/utils';
import { longDateValue } from '@/lib/valueFormatters';
import { hasWorkDone, workDonePath } from '@/lib/actionWorkTab';
import type { GovernanceActionDetailRecord } from '@/services/requests/governanceActionDetail.contract';
import { shownActionTitle } from '@/lib/governanceActionTitle';
import { actionTypeHref } from '@/lib/governanceActionTypes';
import type { ActionFrameLabels } from '@/lib/pageTrails';
import { GovernanceActionFrame } from './GovernanceActionFrame';
import { ActionId } from './ActionId';
import { VotingCenterCta } from './VotingCenterCta';
import { ActionSentiment } from '@/components/votingCenter/ActionSentiment';
import { useAccountBoundSession } from '@/components/votingCenter/useVotingCenter';
import { governanceActionRef } from '@/lib/governanceActionId';
import { referenceStatusLabel } from '@/lib/governanceReference';
import { ActionVoteParticipation } from './ActionVoteParticipation';
import {
  ActionFundingFigures,
  ActionTreasury,
  ActionOrigin,
} from './GovernanceActionFunding';
import { CatalystProposalsPanel } from '@/components/catalyst/CatalystProposalsPanel';
import { ActionIdentity } from './GovernanceActionIdentity';
import { GovernanceActionTabs } from './GovernanceActionTabs';
import { GovernanceActionSteps } from './GovernanceActionSteps';
import { ActionPageFreshness } from './ActionPageFreshness';
import { ActionSource } from './ActionSource';
import { actionStatusBadges, actionTypeKeys } from './actionPresentation';

const subscribeHydration = () => () => {};
const clientReady = () => true;
const serverReady = () => false;

export function GovernanceActionDetail({
  record,
  labels,
  copyUrl,
  identity,
  source,
  whoVoted,
  network = 'mainnet',
}: {
  record: GovernanceActionDetailRecord;
  labels: ActionFrameLabels;
  copyUrl: string;
  identity?: ReactNode;
  source?: ReactNode;
  whoVoted?: ReactNode;
  network?: 'mainnet' | 'preview';
}) {
  const t = useTranslations('governanceActionDetail');
  const reference = useTranslations('governanceReference');
  const surveys = useTranslations('surveyLinks');
  const sentiment = useTranslations('votingCenter');
  const locale = useLocale();
  const { governance } = useExternalLinks();
  const headLinks = governance(record.id, { currentActionId: record.id });
  const linkName = useExternalLinkName();
  const [copyResult, setCopyResult] = useState('');
  const interactive = useSyncExternalStore(
    subscribeHydration,
    clientReady,
    serverReady,
  );
  const submissionDate =
    longDateValue(record.submissionDate, locale) ?? t('dateUnavailable');
  const shownTitle = shownActionTitle(record);
  const typeName =
    record.type && reference(`type.${actionTypeKeys[record.type]}`);
  const badges = (
    <div
      className="gap-space-2 mt-space-6 flex flex-wrap items-center"
      data-action-badges
    >
      {record.type && typeName && (
        <Link
          href={actionTypeHref(record.type)}
          aria-label={t('typeMeaning', { type: typeName })}
          className={cx('rounded-small [&_span]:underline', focusRing)}
        >
          <Badge kind="neutral">{typeName}</Badge>
        </Link>
      )}
      <Badge {...actionStatusBadges[record.status]}>
        {reference(referenceStatusLabel(record.status))}
      </Badge>
      {record.isMandate && <Badge kind="neutral">{t('mandate')}</Badge>}
    </div>
  );
  return (
    <div
      className="pb-space-9 min-w-0"
      data-governance-action-detail
      data-action-interactive={interactive}
    >
      <GovernanceActionFrame
        kind="action"
        title={shownTitle || reference('titleUnavailable')}
        actionTitle={shownTitle}
        labels={labels}
        beforeTitle={badges}
        aside={
          <ActionSource
            network={network}
            freshness={record}
            stale={record.stale === true}
          />
        }
      />
      <div className="gap-space-3 mb-space-8 flex min-w-0 flex-col items-start">
        <ActionId id={record.id} />
        <ActionFundingFigures record={record} />
        <p data-offline-text="" className="type-body text-text-secondary">
          {t('submitted', {
            epoch: record.submissionEpoch ?? 'none',
            date: submissionDate,
          })}
        </p>
        <div
          className="gap-space-3 flex flex-wrap items-center"
          data-action-head-links
        >
          {headLinks.map((handoff) => (
            <Button
              key={handoff.href}
              href={handoff.href}
              external={handoff.external}
              variant="secondary"
              aria-label={linkName(
                t('openView', { destination: handoff.destination }),
                handoff,
              )}
            >
              {t('openView', { destination: handoff.destination })}
            </Button>
          ))}
          <Button
            disabled={!interactive}
            variant="secondary"
            onClick={() =>
              handleCopyText(
                copyUrl,
                () => setCopyResult(t('linkCopied')),
                () => setCopyResult(t('copyFailed')),
              )
            }
          >
            {t('copyLink')}
          </Button>
        </div>
        <span
          aria-live="polite"
          aria-atomic="true"
          className="type-caption text-text-secondary empty:hidden"
        >
          {copyResult}
        </span>
        {record.stale === true && <ActionPageFreshness />}
      </div>
      <div
        className="gap-space-6 grid min-w-0 items-start lg:grid-cols-[minmax(0,1fr)_360px] 2xl:grid-cols-[minmax(0,1fr)_400px]"
        data-action-columns
      >
        <div className="gap-space-6 flex min-w-0 flex-col" data-action-main>
          {record.status === 'voting' && <VotingCenterCta record={record} />}
          <GovernanceActionSteps record={record} />
          <ActionVotes record={record} />
          <OnlinePart title={surveys('surveys')}>
            <ActionSurveys
              action={record.id}
              title={record.title}
              voting={record.status === 'voting' && record.stale !== true}
              expiry={
                record.expirationEpoch ??
                record.lifecycle.votingDeadline?.epoch ??
                null
              }
            />
          </OnlinePart>
          <OnlinePart title={sentiment('actionSentiment.network')}>
            <PublicSentiment
              id={record.id}
              voting={record.status === 'voting'}
            />
          </OnlinePart>
          {whoVoted}
          {record.type === 'treasury-withdrawal' && (
            <ActionTreasury
              treasury={record.treasury}
              status={record.status}
              workPath={
                hasWorkDone(record) ? workDonePath(record.id) : undefined
              }
              groupName={
                record.origin.proposals[0]?.group.name ??
                record.origin.mandates[0]?.group.name ??
                ''
              }
            />
          )}
          <ActionOrigin
            origin={record.origin}
            entity={record.identity.entity}
          />
          {record.identity.entity && linksCatalyst(record.identity.entity) && (
            <CatalystProposalsPanel
              slug={record.identity.entity.slug}
              name={record.identity.entity.name}
            />
          )}
          <GovernanceActionTabs record={record} />
        </div>
        <div
          className="lg:sticky-rail gap-space-6 flex min-w-0 flex-col"
          data-action-side
        >
          {identity ?? <ActionIdentity record={record} />}
          {source}
        </div>
      </div>
    </div>
  );
}

function PublicSentiment({ id, voting }: { id: string; voting: boolean }) {
  const action = governanceActionRef(id);
  const { session, stale } = useAccountBoundSession();
  const voter = stale || session.isError ? null : session.data;
  if (!action) return null;
  return (
    <div
      data-public-sentiment
      className="rounded-large border-border-subtle bg-surface-raised p-space-6 min-w-0 border"
    >
      {voter && voter.role !== 'delegator' ? (
        <ActionSentiment
          action={action}
          networkOnly
          role={voter.role}
          credential={voter.credential}
        />
      ) : (
        <ActionSentiment action={action} networkOnly invite={voting} />
      )}
    </div>
  );
}

function ActionVotes({ record }: { record: GovernanceActionDetailRecord }) {
  const t = useTranslations('governanceActionDetail');
  return (
    <section
      aria-labelledby="action-votes-title"
      className="rounded-large border-border-subtle bg-surface-raised gap-space-4 p-space-6 flex min-w-0 flex-col border"
    >
      <h2 id="action-votes-title" className="type-title-md">
        {t('votes')}
      </h2>
      <ActionVoteParticipation key={record.id} record={record} />
    </section>
  );
}
