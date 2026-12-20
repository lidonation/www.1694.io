'use client';

import { PlaceholderPanel } from '@/components/ui/ShapedLoader';
import { displayThreshold } from '@/lib/governanceThreshold';
import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import type { GovernanceSession } from '@/auth/governanceSession';
import { useAdaFormatter } from '@/components/formatting/Values';
import { longDateValue } from '@/lib/valueFormatters';
import { actionTypeKeys } from '@/components/governance/actionPresentation';
import { GovernanceTallyRows } from '@/components/governance/GovernanceTallyRows';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import {
  LoadingPlaceholder,
  Skeleton,
} from '@/components/ui/LoadingPlaceholder';
import { Link } from '@/components/ui/Link';
import { governanceActionPath } from '@/lib/governanceActionRoute';
import { transactionExplorerUrl } from '@/lib/external/urls';
import { lovelaceAsAda, queueStatus } from '@/lib/votingCenter';
import { getGovernanceActionDetail } from '@/services/requests/governanceActions';
import {
  getActionReview,
  isClosedAction,
  type ActionReview as Review,
} from '@/services/requests/votingCenter';
import { QueueStatusBadge } from './statusBadge';
import { useClosesIn, VotingCenterCrumbs } from './DrepQueue';
import { CONFIGURED_NETWORK_ID } from '@/constants';
import { readRationaleDraft } from '@/lib/votingCenterRationale';
import { ConstitutionChecklist } from './ConstitutionChecklist';
import { RationaleDraftPage } from './RationaleDraftPage';
import { RationaleDialog } from './RationaleDialog';
import { DrepVoteDialog } from './DrepVoteDialog';
import { Ballot } from './Ballot';
import { ActionSentiment } from './ActionSentiment';
import { BallotChoiceControls } from './BallotChoiceControls';
import { useBallot } from './useBallot';
import { DrepReply } from './DrepReply';
import type { VoteReceipt } from '@/lib/votingCenterVoteReceipt';
import { votingCenterKey } from './useVotingCenter';

type Detail = Awaited<ReturnType<typeof getGovernanceActionDetail>>;

/** Spec 20, section 6, without the sentiment panel (#580). */
export function ActionReview({
  id,
  actionRef,
  session,
  rationale = false,
}: {
  id: string;
  actionRef: string;
  session: GovernanceSession;
  rationale?: boolean;
}) {
  const t = useTranslations('votingCenter');
  const client = useQueryClient();
  const [revoting, setRevoting] = useState(false);
  const [confirmed, setConfirmed] = useState<VoteReceipt>();
  // Bumped when the rationale dialog closes so the saved draft below is read again.
  const [, setRationaleSeen] = useState(0);
  const types = useTranslations('governanceReference.type');
  const closesIn = useClosesIn();
  const voteHeading = useRef<HTMLHeadingElement>(null);
  const ballot = useBallot(session.credential);
  const ballotEntry = ballot.entries.find(
    (entry) => entry.action === actionRef,
  );
  const draft = ballotEntry?.choice ?? null;
  const review = useQuery({
    queryKey: votingCenterKey(session.credential, 'review', actionRef),
    queryFn: ({ signal }) => getActionReview(actionRef, signal),
    retry: false,
    refetchOnWindowFocus: false,
  });
  const detail = useQuery({
    queryKey: ['governance-action-detail', id],
    queryFn: () => getGovernanceActionDetail(id),
    retry: false,
    refetchOnWindowFocus: false,
    enabled: !rationale,
  });

  const scope = {
    credential: session.credential,
    actionRef,
    network: CONFIGURED_NETWORK_ID,
  };

  if (review.isPending)
    return (
      <Frame>
        <LoadingPlaceholder label={t('review.loading')}>
          <Skeleton className="h-10 w-80" />
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <PlaceholderPanel className="min-h-64" />
            <PlaceholderPanel className="min-h-44" />
          </div>
        </LoadingPlaceholder>
      </Frame>
    );
  if (review.isError) {
    const closed = isClosedAction(review.error);
    const checklist = closed ? readRationaleDraft(scope)?.checklist : undefined;
    return (
      <Frame>
        <div className="flex max-w-[40rem] flex-col items-start gap-4">
          <h1 className="type-title-xl">{t('title')}</h1>
          <Alert
            kind={closed ? 'warning' : 'danger'}
            title={t(closed ? 'review.closed.title' : 'review.failed.title')}
          >
            {t(closed ? 'review.closed.body' : 'review.failed.body')}
          </Alert>
          <div className="flex flex-wrap gap-3">
            {closed && !rationale && (
              <DrepVoteDialog
                scope={scope}
                title={t('title')}
                choice={null}
                rationale={null}
                label={t('ballot.voteNow')}
                hidden
                onConfirmed={setConfirmed}
              />
            )}
            {checklist && !rationale && (
              <Button
                variant="secondary"
                href={`/voting-center/actions/${id}/rationale`}
              >
                {t('checklist.readSaved')}
              </Button>
            )}
            {closed ? (
              <Button
                variant="secondary"
                href={`${governanceActionPath}/${id}`}
              >
                {t('review.fullAction')}
              </Button>
            ) : (
              <Button variant="secondary" onClick={() => void review.refetch()}>
                {t('review.failed.retry')}
              </Button>
            )}
            <Button variant="text" href="/voting-center">
              {t(closed ? 'review.closed.back' : 'review.failed.back')}
            </Button>
          </div>
          {checklist && rationale && (
            <ConstitutionChecklist type={null} draft={checklist} closed />
          )}
          {closed && !rationale && (
            <DrepReply action={actionRef} credential={session.credential} />
          )}
        </div>
      </Frame>
    );
  }

  const data = review.data;
  const type = data.type ? types(actionTypeKeys[data.type]) : null;
  const actionHref = `/voting-center/actions/${id}`;
  if (rationale)
    return (
      <Frame current={t('rationale.title')}>
        <RationaleDraftPage scope={scope} action={data} backHref={actionHref} />
        <Ballot credential={session.credential} actions={[data]} />
      </Frame>
    );
  const savedRationale = readRationaleDraft(scope);
  const vote = confirmed
    ? {
        choice: confirmed.choice,
        txHash: confirmed.hash,
        castAt: null,
        epoch: null,
      }
    : data.vote;
  const status = queueStatus(
    confirmed ? { kind: 'voted', vote: confirmed.choice } : data.status,
    draft,
  );
  const goToVote = () => {
    voteHeading.current?.scrollIntoView({ block: 'start' });
    voteHeading.current?.focus();
  };

  return (
    <Frame current={type ?? undefined}>
      <header className="flex flex-col gap-2">
        <h1 className="type-title-xl">{data.title ?? t('review.untitled')}</h1>
        <div className="flex flex-wrap items-start gap-2">
          {type ? <Badge kind="neutral">{type}</Badge> : null}
          <QueueStatusBadge status={status} withLine={false} />
        </div>
        <p className="type-caption text-text-secondary font-mono break-all">
          {id}
        </p>
        <p className="type-body-small text-text-secondary">
          {data.closesAt
            ? t('review.closes', {
                when: closesIn(data.closesAt),
                epoch: data.expiryEpoch,
              })
            : t('epoch', { epoch: data.expiryEpoch })}
        </p>
        <div className="lg:hidden">
          <Button variant="text" onClick={goToVote}>
            {t('review.goToVote')}
          </Button>
        </div>
      </header>
      <div className="grid min-w-0 gap-12 lg:grid-cols-[minmax(0,45rem)_minmax(0,27rem)] lg:justify-between">
        <div className="grid min-w-0 content-start gap-6">
          <TheAction id={id} data={data} detail={detail.data} type={type} />
          <ActionSentiment
            action={actionRef}
            role="drep"
            credential={session.credential}
          />
        </div>
        <section
          aria-labelledby="your-vote-heading"
          data-vote-card=""
          className="border-border-subtle bg-surface-raised rounded-large flex min-w-0 flex-col gap-4 self-start border p-5 lg:sticky lg:top-[var(--sticky-aside-top,24px)]"
        >
          <h2
            id="your-vote-heading"
            ref={voteHeading}
            tabIndex={-1}
            className="type-title-md rounded-small focus-visible:outline-2"
          >
            {t('review.voteHeading')}
          </h2>
          {vote && <Voted vote={vote} status={status} />}
          {(!vote || revoting) && (
            <BallotChoiceControls
              credential={session.credential}
              action={actionRef}
              rationale={
                savedRationale ? savedRationale.publication : undefined
              }
            />
          )}
          {vote && !revoting && (
            <Button
              variant="secondary"
              onClick={() => {
                setRevoting(true);
              }}
            >
              {t('review.changeVote')}
            </Button>
          )}
          <DrepVoteDialog
            scope={scope}
            title={data.title ?? t('review.untitled')}
            choice={draft}
            ballot={ballotEntry}
            disabled={ballot.saving || ballot.isPending || ballot.isError}
            rationale={
              savedRationale?.publication ?? ballotEntry?.rationale ?? null
            }
            label={t('ballot.voteNow')}
            hidden={!!vote && !revoting}
            onConfirmed={(receipt) => {
              if (receipt.ballot)
                ballot.remove({ action: actionRef, value: receipt.ballot });
              setConfirmed(receipt);
              setRevoting(false);
              void client.invalidateQueries({
                queryKey: votingCenterKey(session.credential, 'queue'),
              });
              void client.invalidateQueries({
                queryKey: votingCenterKey(
                  session.credential,
                  'review',
                  actionRef,
                ),
              });
            }}
          />
          {confirmed && !data.vote && (
            <div className="flex flex-col items-start gap-2">
              <p role="status" className="type-caption text-text-secondary">
                {t('reply.waitingForVote')}
              </p>
              <Button
                pending={review.isFetching}
                onClick={() => void review.refetch()}
              >
                {t('reply.refreshVote')}
              </Button>
            </div>
          )}
          {data.vote && (
            <DrepReply
              action={actionRef}
              credential={session.credential}
              signals={data.signals}
              vote={vote?.choice}
            />
          )}
          {savedRationale?.publication && (
            <p className="type-caption text-text-secondary">
              {t('rationale.readyForVote')}
            </p>
          )}
          <RationaleDialog
            scope={scope}
            action={data}
            onClose={() => setRationaleSeen((seen) => seen + 1)}
            trigger={
              <Button variant="secondary">
                {t(
                  savedRationale?.text.trim() || savedRationale?.checklist
                    ? 'rationale.edit'
                    : 'rationale.add',
                )}
              </Button>
            }
          />
        </section>
      </div>
      <Ballot credential={session.credential} actions={[data]} />
    </Frame>
  );
}

function Frame({
  current,
  children,
}: {
  current?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      data-ballot-page
      className="ballot-page base_container py-space-6 gap-space-5 flex min-w-0 flex-col wrap-anywhere"
    >
      <VotingCenterCrumbs current={current} />
      {children}
    </div>
  );
}

function Fact({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid min-w-0 gap-1 md:grid-cols-[11rem_minmax(0,1fr)] md:gap-4">
      <dt className="type-caption-strong text-text-secondary">{label}</dt>
      <dd className="type-body-small min-w-0">{children}</dd>
    </div>
  );
}

function TheAction({
  id,
  data,
  detail,
  type,
}: {
  id: string;
  data: Review;
  detail: Detail | undefined;
  type: string | null;
}) {
  const t = useTranslations('votingCenter');
  const bodies = useTranslations('governanceReference.tally.body');
  const format = useFormatter();
  const ada = useAdaFormatter();
  const votes = detail?.kind === 'ok' ? detail.data.votes : null;
  const percent = (value: number) =>
    format.number(value / 100, { style: 'percent', maximumFractionDigits: 2 });
  const info = data.type === 'info';
  const thresholds = votes?.tallies.flatMap((row) => {
    const value = displayThreshold(row);
    return value === null
      ? []
      : [
          t('review.thresholdPart', {
            body: bodies(row.body),
            value: percent(value),
          }),
        ];
  });
  const drepThreshold = displayThreshold(
    votes?.tallies.find((row) => row.body === 'drep'),
  );
  let threshold = t('review.thresholdUnknown');
  if (info) threshold = t('review.infoThreshold');
  else if (thresholds?.length)
    threshold = [
      thresholds.join(' · '),
      ...(votes && !votes.votingBodies.includes('spo')
        ? [t('review.noSpo')]
        : []),
    ].join('. ');
  const treasury = data.treasury;
  let effect = t('review.treasuryNone');
  if (treasury) {
    const amount = ada(lovelaceAsAda(treasury.withdrawalLovelace), 'headline');
    effect =
      treasury.treasuryLovelace && treasury.treasuryLovelace !== '0'
        ? t('review.treasuryShare', {
            amount,
            treasury: ada(lovelaceAsAda(treasury.treasuryLovelace), 'headline'),
            share: format.number(
              Number(
                (BigInt(treasury.withdrawalLovelace) * BigInt(1_000_000)) /
                  BigInt(treasury.treasuryLovelace),
              ) / 1_000_000,
              { style: 'percent', maximumFractionDigits: 2 },
            ),
          })
        : t('review.treasuryAmount', { amount });
  }
  return (
    <section
      aria-labelledby="the-action-heading"
      className="flex min-w-0 flex-col gap-4"
    >
      <h2 id="the-action-heading" className="type-title-md">
        {t('review.actionHeading')}
      </h2>
      <dl className="flex flex-col gap-4">
        <Fact label={t('review.type')}>{type ?? '—'}</Fact>
        <Fact label={t('review.threshold')}>{threshold}</Fact>
        <Fact label={t('review.liveTally')}>
          {votes ? (
            <div className="flex flex-col gap-2">
              <GovernanceTallyRows tally={votes} infoAction={info} stacked />
              {!info && typeof drepThreshold === 'number' ? (
                <p className="type-caption text-text-secondary">
                  {t('review.needs', { threshold: percent(drepThreshold) })}
                </p>
              ) : null}
            </div>
          ) : (
            t('review.thresholdUnknown')
          )}
        </Fact>
        <Fact label={t('review.treasury')}>{effect}</Fact>
        <Fact label={t('review.survey')}>
          {data.survey ? (
            <div className="flex flex-col items-start gap-2">
              <Badge kind="neutral">
                {t(`review.source.${data.survey.source}`)}
              </Badge>
              <span className="type-caption font-mono break-all">
                {t('review.surveyId', {
                  id: `${data.survey.txHash}#${data.survey.index}`,
                })}
              </span>
              {data.survey.title ? (
                <span lang="und">{data.survey.title}</span>
              ) : null}
              <span className="type-caption text-text-secondary">
                {t(`review.why.${data.survey.source}`, {
                  epoch: data.survey.endEpoch,
                })}
              </span>
            </div>
          ) : (
            t('review.noSurvey')
          )}
        </Fact>
      </dl>
      <Link href={`${governanceActionPath}/${id}`} arrow>
        {t('review.fullAction')}
      </Link>
    </section>
  );
}

function Voted({
  vote,
  status,
}: {
  vote: NonNullable<Review['vote']>;
  status: ReturnType<typeof queueStatus>;
}) {
  const t = useTranslations('votingCenter');
  const locale = useLocale();
  const date = vote.castAt && longDateValue(vote.castAt, locale);
  return (
    <>
      <QueueStatusBadge status={status} />
      {date && vote.epoch !== null ? (
        <p className="type-body-small text-text-secondary">
          {t('review.confirmed', { date, epoch: vote.epoch })}
        </p>
      ) : null}
      <p className="type-caption font-mono break-all">
        {t('review.transaction', { hash: vote.txHash })}
      </p>
      <Link href={transactionExplorerUrl(vote.txHash)} external>
        {t('review.viewTransaction')}
      </Link>
    </>
  );
}
