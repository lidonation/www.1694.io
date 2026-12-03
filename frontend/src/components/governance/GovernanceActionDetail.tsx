'use client';

import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/Badge';
import type { StatusKind, BadgeMark } from '@/components/ui/feedback.types';
import { Button } from '@/components/ui/Button';
import { DateValue } from '@/components/formatting/Values';
import english from '../../../messages/governance-action-detail.en.json';
import { useFeatureTranslations } from '@/hooks/useFeatureTranslations';
import { handleCopyText } from '@/lib/utils';
import type { GovernanceActionDetailRecord } from '@/services/requests/governanceActionDetail.contract';
import {
  GovernanceActionFrame,
  type ActionFrameLabels,
} from './GovernanceActionFrame';
import { ActionId } from './ActionId';
import { GovToolCta } from './GovToolCta';
import { GovernanceTallyRows } from './GovernanceTallyRows';
import { GovernanceActionSteps } from './GovernanceActionSteps';

const subscribeHydration = () => () => {};
const clientReady = () => true;
const serverReady = () => false;

const typeKeys = {
  'treasury-withdrawal': 'treasury_withdrawals',
  'parameter-change': 'parameter_change',
  'hard-fork': 'hard_fork_initiation',
  'committee-update': 'new_committee',
  'new-constitution': 'new_constitution',
  'no-confidence': 'no_confidence',
  info: 'info_action',
} as const;

const statusStyles: Record<
  GovernanceActionDetailRecord['status'],
  { kind: StatusKind; mark: BadgeMark }
> = {
  voting: { kind: 'info', mark: 'ring' },
  ratified: { kind: 'success', mark: 'dot' },
  enacted: { kind: 'success', mark: 'dot' },
  expired: { kind: 'neutral', mark: 'dash' },
  dropped: { kind: 'neutral', mark: 'square' },
};

export function GovernanceActionDetail({
  record,
  labels,
  copyUrl,
  identity,
  source,
  network = 'mainnet',
}: {
  record: GovernanceActionDetailRecord;
  labels: ActionFrameLabels;
  copyUrl: string;
  identity?: ReactNode;
  source?: ReactNode;
  network?: 'mainnet' | 'preview';
}) {
  const t = useFeatureTranslations('governanceActionDetail', english);
  const reference = useTranslations('governanceReference');
  const list = useTranslations('governanceActionList');
  const locale = useLocale();
  const [copyResult, setCopyResult] = useState('');
  const interactive = useSyncExternalStore(
    subscribeHydration,
    clientReady,
    serverReady,
  );
  const submissionDate = record.submissionDate
    ? new Intl.DateTimeFormat(locale, {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(new Date(record.submissionDate))
    : t('dateUnavailable');
  const badges = (
    <div
      className="gap-space-2 mt-space-6 flex flex-wrap items-center"
      data-action-badges
    >
      {record.type && (
        <Badge kind="neutral">
          {reference(`type.${typeKeys[record.type]}`)}
        </Badge>
      )}
      <Badge {...statusStyles[record.status]}>
        {record.status === 'voting'
          ? t('inVoting')
          : reference(`status.${record.status}`)}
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
        title={record.title || reference('titleUnavailable')}
        actionTitle={record.title}
        labels={labels}
        beforeTitle={badges}
      />
      <div className="gap-space-3 mb-space-8 flex min-w-0 flex-col items-start">
        <ActionId id={record.id} />
        <p className="type-body text-text-secondary">
          {t('submitted', {
            epoch: record.submissionEpoch ?? t('epochUnavailable'),
            date: submissionDate,
          })}
        </p>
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
        <span
          aria-live="polite"
          aria-atomic="true"
          className="type-caption text-text-secondary empty:hidden"
        >
          {copyResult}
        </span>
        <div
          className="type-caption text-text-secondary gap-space-2 flex flex-wrap items-center"
          data-action-source
        >
          <Badge
            kind={network === 'preview' ? 'warning' : 'info'}
            mark="square"
          >
            {list(network === 'preview' ? 'sourcePreview' : 'sourceMainnet')}
          </Badge>
          <span>
            {record.epoch === null
              ? list('epochUnavailable')
              : list('epoch', { epoch: record.epoch })}
            {' · '}
            {list.rich('updated', {
              date: () => <DateValue value={record.updatedAt} hideEpoch />,
            })}
          </span>
          {record.stale && <Badge kind="warning">{list('stale')}</Badge>}
        </div>
      </div>
      <div
        className="gap-space-6 grid min-w-0 items-start lg:grid-cols-[minmax(0,1fr)_360px] 2xl:grid-cols-[minmax(0,1fr)_400px]"
        data-action-columns
      >
        <div className="gap-space-6 flex min-w-0 flex-col" data-action-main>
          {record.status === 'voting' && (
            <GovToolCta actionId={{ id: record.id }} />
          )}
          <GovernanceActionSteps record={record} />
          <ActionVotes record={record} />
        </div>
        <div className="gap-space-6 flex min-w-0 flex-col" data-action-side>
          {identity}
          {source}
        </div>
      </div>
    </div>
  );
}

function ActionVotes({ record }: { record: GovernanceActionDetailRecord }) {
  const t = useFeatureTranslations('governanceActionDetail', english);
  const locale = useLocale();
  const { votes } = record;
  const bodies = votes.votingBodies.filter(
    (body) => body !== 'drep' || votes.bootstrapPhase !== true,
  );
  const names = new Intl.ListFormat(locale, {
    style: 'long',
    type: 'conjunction',
  }).format(bodies.map((body) => t(`body.${body}`)));
  const cast = votes.cast.filter((row) =>
    votes.votingBodies.includes(row.body),
  );
  const empty =
    cast.length > 0 &&
    cast.every((row) => row.yes + row.no + row.abstain === 0);
  return (
    <section
      aria-labelledby="action-votes-title"
      className="rounded-large border-border-subtle bg-surface-raised gap-space-4 p-space-6 flex min-w-0 flex-col border"
    >
      <h2 id="action-votes-title" className="type-title-md">
        {t('votes')}
      </h2>
      {empty && <p className="type-body text-text-secondary">{t('noVotes')}</p>}
      <GovernanceTallyRows tally={votes} infoAction={record.type === 'info'} />
      {cast.length > 0 && (
        <div className="gap-space-2 flex min-w-0 flex-col">
          <h3 className="type-caption-strong">{t('cast')}</h3>
          <dl className="gap-space-3 grid min-w-0">
            {cast.map((row) => (
              <div
                key={row.body}
                className="gap-space-1 grid min-w-0 md:grid-cols-[10rem_minmax(0,1fr)]"
              >
                <dt className="type-caption-strong">{t(`body.${row.body}`)}</dt>
                <dd className="type-caption text-text-secondary m-0">
                  {t('counts', row)}
                  {row.body === 'committee' && row.didNotVote !== null && (
                    <> · {t('didNotVote', { count: row.didNotVote })}</>
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}
      {bodies.length > 0 && (
        <p className="type-body-small text-text-secondary">
          {t('whoVotes', { bodies: names })}
          {record.type !== 'info' && votes.bootstrapPhase === false && (
            <> {t('nonVoters')}</>
          )}
        </p>
      )}
      {record.type === 'parameter-change' &&
        votes.securityRelevant === true && (
          <p className="type-body-small text-text-secondary">{t('security')}</p>
        )}
    </section>
  );
}
