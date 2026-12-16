'use client';

import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { useExternalLinks } from '@/hooks/useExternalLinks';
import { ActionSurveys } from '@/components/surveys/ActionSurveys';
import { VoteSplitBar } from '@/components/votes/VoteSplitBar';
import { useExternalLinkName } from '@/components/ui/ExternalLink';
import { handleCopyText } from '@/lib/utils';
import { longDateValue, lovelaceAdaValue } from '@/lib/valueFormatters';
import { useAdaFormatter } from '@/components/formatting/Values';
import type { GovernanceActionDetailRecord } from '@/services/requests/governanceActionDetail.contract';
import {
  GovernanceActionFrame,
  type ActionFrameLabels,
} from './GovernanceActionFrame';
import { ActionId } from './ActionId';
import { VotingCenterCta } from './VotingCenterCta';
import { ActionSentiment } from '@/components/votingCenter/ActionSentiment';
import { useAccountBoundSession } from '@/components/votingCenter/useVotingCenter';
import { governanceActionRef } from '@/lib/governanceActionId';
import { GovernanceTallyRows } from './GovernanceTallyRows';
import { ActionVoteParticipation } from './ActionVoteParticipation';
import { ActionTreasury, ActionOrigin } from './GovernanceActionFunding';
import { ActionIdentity, ActionAbstract } from './GovernanceActionIdentity';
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
  const badges = (
    <div
      className="gap-space-2 mt-space-6 flex flex-wrap items-center"
      data-action-badges
    >
      {record.type && (
        <Badge kind="neutral">
          {reference(`type.${actionTypeKeys[record.type]}`)}
        </Badge>
      )}
      <Badge {...actionStatusBadges[record.status]}>
        {record.status === 'voting'
          ? reference('status.votingOpen')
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
        title={
          record.anchor.state === 'unreachable'
            ? reference('titleUnavailable')
            : record.title || reference('titleUnavailable')
        }
        actionTitle={
          record.anchor.state === 'unreachable' ? null : record.title
        }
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
        <p className="type-body text-text-secondary">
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
          <ActionSurveys
            action={record.id}
            voting={record.status === 'voting' && record.stale !== true}
            expiry={
              record.expirationEpoch ??
              record.lifecycle.votingDeadline?.epoch ??
              null
            }
          />
          <PublicSentiment id={record.id} />
          {whoVoted}
          {record.type === 'treasury-withdrawal' && (
            <ActionTreasury
              treasury={record.treasury}
              status={record.status}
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
          <ActionAbstract record={record} />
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

function PublicSentiment({ id }: { id: string }) {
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
        <ActionSentiment action={action} networkOnly />
      )}
    </div>
  );
}

function BallotBreakdown({
  row,
  votingOpen,
}: {
  row: GovernanceActionDetailRecord['votes']['cast'][number];
  votingOpen: boolean;
}) {
  const t = useTranslations('votesTab');
  const detail = useTranslations('governanceActionDetail');
  const vote = useTranslations('governanceReference.vote');
  const format = useFormatter();
  const formatAda = useAdaFormatter();
  const segments = [
    {
      key: 'yes',
      count: row.yes,
      stake: row.yesStakeLovelace,
      label: t('yes'),
      tone: 'bg-status-success',
    },
    {
      key: 'no',
      count: row.no,
      stake: row.noStakeLovelace,
      label: detail('explicitNo'),
      tone: 'bg-status-danger',
    },
    {
      key: 'abstain',
      count: row.abstain,
      stake: row.abstainStakeLovelace,
      label: t('abstain'),
      tone: 'bg-text-secondary',
    },
    {
      key: 'didNotVote',
      count: row.didNotVote,
      stake: row.didNotVoteStakeLovelace,
      label: vote(votingOpen ? 'notVotedYet' : 'notVoted'),
      tone: 'bg-status-info',
    },
  ];

  return (
    <div className="flex min-w-0 flex-col gap-2">
      {row.body === 'committee' && row.didNotVote !== null && (
        <VoteSplitBar
          data-ballot-bar=""
          className="overflow-hidden rounded-full"
          segments={segments}
        />
      )}
      <p className="m-0 flex flex-wrap gap-x-3 gap-y-1">
        {segments.map(({ key, count, stake, label, tone }) => {
          const ada = lovelaceAdaValue(stake);
          return (
            <span key={key} className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className={`size-2 shrink-0 rounded-full ${tone}`}
              />
              <span>
                {label}:{' '}
                {count === null
                  ? detail('countUnavailable')
                  : format.number(count)}
                {row.body !== 'committee' && (
                  <>
                    {' '}
                    (
                    {ada === null
                      ? detail('adaUnavailable')
                      : formatAda(ada, 'list')}
                    )
                  </>
                )}
              </span>
            </span>
          );
        })}
      </p>
      {row.body !== 'committee' && row.didNotVote !== null && (
        <p className="m-0">{detail('snapshotNonVoters')}</p>
      )}
    </div>
  );
}

function ActionVotes({ record }: { record: GovernanceActionDetailRecord }) {
  const t = useTranslations('governanceActionDetail');
  const tallyText = useTranslations('governanceReference.tally');
  const voterText = useTranslations('governanceActionVoters');
  const locale = useLocale();
  const { votes } = record;
  const infoAction = record.type === 'info';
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
  const tallyShown = !infoAction && votes.tallyState !== 'unavailable';
  const hasStakeBreakdown = cast.some(
    (row) =>
      row.yesStakeLovelace != null ||
      row.noStakeLovelace != null ||
      row.abstainStakeLovelace != null ||
      row.didNotVoteStakeLovelace != null ||
      row.didNotVote !== null,
  );
  return (
    <section
      aria-labelledby="action-votes-title"
      className="rounded-large border-border-subtle bg-surface-raised gap-space-4 p-space-6 flex min-w-0 flex-col border"
    >
      <h2 id="action-votes-title" className="type-title-md">
        {t('votes')}
      </h2>
      {empty && <p className="type-body text-text-secondary">{t('noVotes')}</p>}
      {votes.tallyState === 'unavailable' &&
        (!infoAction || cast.length === 0) && (
          <p className="type-caption text-text-secondary">
            {infoAction ? voterText('unavailable') : tallyText('unavailable')}
          </p>
        )}
      {infoAction && (
        <p className="type-body-small text-text-secondary">
          {t('infoNoRatification')}
        </p>
      )}
      <ActionVoteParticipation record={record} />
      {tallyShown && <GovernanceTallyRows tally={votes} />}
      {(!tallyShown || hasStakeBreakdown) && cast.length > 0 && (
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
                  <BallotBreakdown
                    row={row}
                    votingOpen={record.status === 'voting'}
                  />
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}
      {bodies.length > 0 && (
        <p className="type-body-small text-text-secondary">
          {t('whoVotes', { bodies: names })}
          {!infoAction && votes.bootstrapPhase === false && (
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
