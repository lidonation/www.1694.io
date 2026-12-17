'use client';

import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { pendingVotes } from './pendingVotes';
import { SelectButton } from '@/components/ui/SelectButton';
import { Checkbox } from '@/components/ui/Checkbox';
import { errorCode } from '@/lib/cardano/votingCenterFees';
import { planDrepBatch } from '@/services/requests/votingCenterBatch';
import type { QueueAction } from '@/services/requests/votingCenter';
import { useBallot } from './useBallot';
import { BallotTransaction } from './BallotTransaction';
import { DrepBatch } from './DrepBatch';
import { BatchTransactions, useBatchProgress } from './BatchTransactions';

import './ballot.css';

export function Ballot({
  credential,
  actions = [],
  queue = false,
  awaitingQueue = false,
}: {
  credential: string;
  actions?: QueueAction[];
  queue?: boolean;
  awaitingQueue?: boolean;
}) {
  const t = useTranslations('votingCenter');
  const client = useQueryClient();
  const lastPlanKey = ['ballot-last-plan', credential];
  const lastPlan = useQuery<Awaited<ReturnType<typeof planDrepBatch>>>({
    queryKey: lastPlanKey,
    queryFn: async () => [],
    enabled: false,
  });
  const ballot = useBallot(credential);
  const progress = useBatchProgress(credential);

  const votes = awaitingQueue ? [] : pendingVotes(ballot.entries, actions);
  const input = votes.map(({ action, choice, rationale, includeSurvey }) => ({
    action,
    choice,
    rationale,
    includeSurvey,
  }));
  const plan = useQuery({
    queryKey: ['ballot-plan', credential, input],
    queryFn: async () => {
      const groups = await planDrepBatch(credential, input, {
        mode: 'sponsored',
      });
      client.setQueryData(lastPlanKey, groups);
      return groups;
    },
    enabled: !ballot.isError && !ballot.saving && votes.length > 0,
    retry: false,
    placeholderData: (previous) => previous,
    staleTime: 10_000,
  });
  const candidate = plan.data ?? lastPlan.data;
  const groups = candidate?.every((group) =>
    group.votes.every((v) =>
      votes.some((e) => e.action === v.action && e.choice === v.choice),
    ),
  )
    ? candidate
    : undefined;
  const estimated =
    ballot.saving || plan.isFetching || plan.isError || plan.isPlaceholderData;
  const feeProblem = errorCode(plan.error);
  const canSign =
    !ballot.saving &&
    !ballot.isError &&
    votes.length > 0 &&
    ((!estimated && !!plan.data) ||
      feeProblem === 'sponsorship_limit_reached' ||
      feeProblem === 'sponsorship_unavailable');
  const titles = new Map(
    actions.map((a) => [a.action, a.title ?? t('review.untitled')]),
  );
  const dock = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const element = dock.current;
    if (!element || !votes.length) return;
    const page = element.closest<HTMLElement>('[data-ballot-page]');
    const measure = () =>
      page?.style.setProperty(
        '--ballot-dock-height',
        `${element.getBoundingClientRect().height}px`,
      );
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => {
      observer.disconnect();
      page?.style.removeProperty('--ballot-dock-height');
    };
  }, [votes.length]);
  const renderControls = (action: string) => {
    const entry = votes.find((entry) => entry.action === action);
    if (!entry) return null;
    return (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        {queue && (
          <div className="w-36">
            <SelectButton
              label={t('roleAccess.voteFor', {
                action: titles.get(action) ?? action,
              })}
              value={entry.choice}
              disabled={ballot.saving}
              options={(['yes', 'no', 'abstain'] as const).map((value) => ({
                value,
                label: t(`choice.${value}`),
              }))}
              onValueChange={(choice) =>
                ballot.save({
                  action,
                  value: {
                    ...entry,
                    choice: choice as typeof entry.choice,
                    inBallot:
                      choice !==
                      actions.find((row) => row.action === action)?.vote
                        ?.choice,
                  },
                })
              }
            />
          </div>
        )}
        <p className="type-caption text-text-secondary">
          {t(entry.rationale ? 'batch.anchored' : 'batch.noAnchor')}
        </p>
        <Checkbox
          label={t('batch.includeSurvey')}
          checked={entry.includeSurvey}
          disabled={ballot.saving}
          onCheckedChange={(includeSurvey) =>
            ballot.save({ action, value: { ...entry, includeSurvey } })
          }
        />
        <Button
          variant="text"
          disabled={ballot.saving}
          onClick={() =>
            ballot.save({ action, value: { ...entry, inBallot: false } })
          }
        >
          {t('ballot.remove')}
        </Button>
      </div>
    );
  };
  const renderNotices = () =>
    ballot.entries
      .filter((entry) => entry.removedReason)
      .map((entry) => (
        <p role="status" key={entry.action}>
          {t('ballot.left', {
            action: titles.get(entry.action) ?? entry.action,
            reason: t(`ballot.reason.${entry.removedReason}`),
          })}
        </p>
      ));
  const renderBody = () => {
    if (ballot.isPending) return <p role="status">{t('ballot.loading')}</p>;
    if (ballot.isError)
      return (
        <div role="alert">
          <p>{t('ballot.loadFailed')}</p>
          <Button variant="secondary" onClick={() => void ballot.refetch()}>
            {t('failed.retry')}
          </Button>
        </div>
      );
    if (!votes.length) return <p>{t('ballot.empty')}</p>;
    return (
      <>
        {groups?.map((group, index) => (
          <BallotTransaction
            key={group.votes[0].action}
            group={group}
            index={index}
            total={groups.length}
            estimated={estimated}
            editable={queue}
            titles={titles}
            renderControls={renderControls}
          />
        ))}
        {!groups && <p role="status">{t('ballot.planning')}</p>}
        {plan.isError && (
          <div role="alert">
            <p>{t('ballot.planFailed')}</p>
            <Button variant="secondary" onClick={() => void plan.refetch()}>
              {t('failed.retry')}
            </Button>
          </div>
        )}
        {!groups &&
          votes.map((entry) => (
            <div key={entry.action}>
              <p>{titles.get(entry.action) ?? entry.action}</p>
              {renderControls(entry.action)}
            </div>
          ))}
        <p role="status">
          {t('ballot.summary', {
            votes: votes.length,
            transactions: groups?.length ?? 0,
          })}
        </p>
        <p className="type-caption text-text-secondary">{t('ballot.fee')}</p>
      </>
    );
  };
  const content = (hideBallot = false) => (
    <div className="flex min-w-0 flex-col gap-4 wrap-anywhere">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {queue && <h2 className="type-title-md">{t('builder')}</h2>}
        <DrepBatch
          credential={credential}
          actions={actions}
          ballotEntries={votes}
          disabled={!canSign}
        />
      </div>
      {!hideBallot && renderBody()}
      {renderNotices()}
      {ballot.saveError && (
        <p role="alert">
          {t('ballot.saveFailed')}{' '}
          <Button variant="text" onClick={ballot.retrySave}>
            {t('failed.retry')}
          </Button>
        </p>
      )}
    </div>
  );
  if (queue)
    return (
      <div className="flex flex-col gap-3">
        <div className="self-end">
          <Button aria-expanded={open} onClick={() => setOpen(!open)}>
            {t('roleAccess.review')} ({votes.length}){' '}
            <span aria-hidden="true">{open ? '▴' : '▾'}</span>
          </Button>
        </div>
        {progress && <BatchTransactions progress={progress} />}
        <div
          inert={!open}
          className={`grid motion-safe:transition-[grid-template-rows] motion-safe:duration-300 ${open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}
        >
          <div className="min-h-0 overflow-hidden">
            <aside
              aria-label={t('ballot.title')}
              className="border-border-subtle bg-surface-raised rounded-large flex flex-col gap-4 border p-5"
            >
              {content(!!progress && !votes.length)}
            </aside>
          </div>
        </div>
        {!open && (
          <>
            {renderNotices()}
            {ballot.saveError && (
              <p role="alert">
                {t('ballot.saveFailed')}{' '}
                <Button onClick={ballot.retrySave}>{t('failed.retry')}</Button>
              </p>
            )}
          </>
        )}
      </div>
    );
  return (
    <div className="ballot-layout-detail">
      {progress && <BatchTransactions progress={progress} />}
      {!votes.length && (
        <div className="ballot-empty-notices">{renderNotices()}</div>
      )}
      {(votes.length > 0 || open) && (
        <>
          <div
            className="ballot-dock border-border-subtle bg-surface-raised fixed inset-x-0 bottom-0 z-30 flex flex-wrap items-center justify-between gap-3 border-t p-4"
            ref={dock}
          >
            <span className="type-body-strong">
              {t('ballot.summary', {
                votes: votes.length,
                transactions: groups?.length ?? 0,
              })}
              {groups?.[0] && (
                <>
                  {' '}
                  ·{' '}
                  {t(
                    estimated ? 'ballot.percentEstimate' : 'ballot.percentFull',
                    {
                      percent: Math.round(
                        (groups[0].size / groups[0].maxTxSize) * 100,
                      ),
                    },
                  )}
                </>
              )}
            </span>
            <Modal
              size="ballot"
              focusTitle
              title={t('ballot.title')}
              open={open}
              onOpenChange={setOpen}
              trigger={
                <Button variant="secondary" aria-expanded={open}>
                  {t('ballot.review')}
                </Button>
              }
            >
              {content()}
            </Modal>
          </div>
        </>
      )}
    </div>
  );
}
