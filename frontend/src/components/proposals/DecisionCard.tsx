'use client';
import { useFundingGroupCopy } from '@/hooks/useFundingGroupCopy';
import { useId } from 'react';
import { useFormatter } from 'next-intl';
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from '@ui-sdk/react/collapsible';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ExternalLink } from '@/components/ui/ExternalLink';
import { focusRing } from '@/components/ui/classes';
import { AdaAmount, DateValue } from '@/components/formatting/Values';
import { FigureStub } from '@/components/budget/FigureStub';
import { recordHandoff } from '@/lib/external/recordHandoff';
import { supportsPoll } from '@/lib/proposalScope';
import type {
  DecisionMechanism,
  DecisionFigure,
} from '@/lib/decisionMechanism';
import type { ProposalPollTally } from '@/hooks/useProposalPollTally';
import { useDecisionTranslations } from './useDecisionTranslations';

export type PollResult =
  | { status: 'loading' }
  | { status: 'none' }
  | { status: 'failed'; retry: () => unknown }
  | { status: 'ready'; tally: ProposalPollTally }
  | { status: 'not-imported'; summary: HistoricalPollSummary };
export type HistoricalPollSummary = {
  passed: boolean;
  submitted: number;
  passedCount: number;
  closedAt: string;
  respondingStake: string;
  readAt?: string;
  sourceName: string;
  sourceUrl: string;
};
type DecisionGroup = {
  name: string;
  slug?: string;
  mechanism?: DecisionMechanism;
};
const cell = 'p-space-2 text-start align-top wrap-anywhere';

export function DecisionCard({
  group,
  figures = [],
  poll,
  showResponses = false,
}: {
  group: DecisionGroup;
  figures?: DecisionFigure[];
  poll?: PollResult;
  showResponses?: boolean;
}) {
  const t = useDecisionTranslations();
  const copy = useFundingGroupCopy();
  const format = useFormatter();
  const id = useId();
  const mechanism = group.mechanism;
  const isPoll = supportsPoll(mechanism ? { mechanism } : undefined);
  return (
    <section aria-labelledby={id} className="space-y-space-4 min-w-0">
      <h2 id={id} className="type-title-sm wrap-anywhere">
        {copy(group.slug, 'decisionTitle', mechanism?.title) ??
          t(isPoll ? 'pollTitle' : 'fallbackTitle')}
      </h2>
      {isPoll ? (
        <PollResultContent
          poll={poll ?? { status: 'loading' }}
          showResponses={showResponses}
        />
      ) : (
        <>
          <p className="type-body-small wrap-anywhere">
            {copy(group.slug, 'decisionHow', mechanism?.how) ??
              t('fallback', { group: group.name || t('unnamedGroup') })}
          </p>
          {mechanism?.passed && (
            <p className="type-body-small wrap-anywhere">
              {copy(group.slug, 'decisionPassed', mechanism.passed)}
            </p>
          )}
          {mechanism?.kind === 'dao-member-vote' && (
            <>
              <dl className="gap-space-3 grid grid-cols-2">
                {(
                  [
                    'voting_members',
                    'requesting_members',
                    'companies_funded',
                    'participation_rate_pct',
                  ] as const
                ).map((metric) => {
                  const figure = figures.find((f) => f.metric === metric);
                  return (
                    <div key={metric} className="min-w-0">
                      <dt className="type-caption text-text-secondary">
                        {t(metric)}
                      </dt>
                      <dd className="type-label wrap-anywhere">
                        {figure ? (
                          <>
                            {typeof figure.value === 'number'
                              ? format.number(figure.value)
                              : figure.value}
                            {metric === 'participation_rate_pct' ? '%' : ''}
                          </>
                        ) : (
                          t('notPublished')
                        )}
                      </dd>
                    </div>
                  );
                })}
              </dl>
              <p className="type-caption text-text-secondary">{t('daoOwn')}</p>
              <FigureStub metric={t('awardVotes')} state="not-published" />
            </>
          )}
          {mechanism?.kind === 'operating-group' && (
            <div>
              <p className="type-label">{t('decisions')}</p>
              <FigureStub metric={t('decisions')} state="not-published" />
            </div>
          )}
          <ul className="space-y-space-2">
            {(mechanism?.recordedAt ?? []).map((link) => {
              const handoff = recordHandoff(link.url, link.label);
              return (
                handoff && (
                  <li key={link.url}>
                    <ExternalLink
                      handoff={handoff}
                      label={
                        mechanism.kind === 'dao-member-vote' &&
                        ['clarity.vote', 'www.clarity.vote'].includes(
                          new URL(link.url).hostname,
                        )
                          ? t('daoLink')
                          : link.label
                      }
                    />
                  </li>
                )
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}

function PollResultContent({
  poll,
  showResponses,
}: {
  poll: PollResult;
  showResponses: boolean;
}) {
  const t = useDecisionTranslations();
  const format = useFormatter();
  if (poll.status === 'loading')
    return <p className="type-body-small">{t('loading')}</p>;
  if (poll.status === 'none')
    return <p className="type-body-small">{t('none')}</p>;
  if (poll.status === 'failed')
    return (
      <div className="space-y-space-3">
        <p role="alert" className="type-body-small">
          {t('failed')}
        </p>
        <Button variant="secondary" onClick={poll.retry}>
          {t('retry')}
        </Button>
      </div>
    );
  if (poll.status === 'not-imported') {
    const s = poll.summary;
    const handoff = recordHandoff(s.sourceUrl, s.sourceName);
    return (
      <div className="space-y-space-3">
        {s.passed && <Badge kind="success">{t('passed')}</Badge>}
        <p>
          {t('historical', { submitted: s.submitted, passed: s.passedCount })}
        </p>
        <p>
          {t('closedAt')}: <DateValue value={s.closedAt} />
        </p>
        <p>
          {t('stake')}: {s.respondingStake}
        </p>
        <FigureStub metric={t('historicalShares')} state="not-imported" />
        {handoff && <ExternalLink handoff={handoff} label={s.sourceName} />}
        {s.readAt && (
          <p>
            {t('sourceRead')}: <DateValue value={s.readAt} />
          </p>
        )}
      </div>
    );
  }
  const { tally } = poll;
  const pending = tally.state === 'pending';
  const final = tally.state === 'final';
  const number = (value: string | null) =>
    value === null ? t('unknown') : `${value}%`;
  const power = (value: string | null) =>
    value === null ? (
      t('unknown')
    ) : (
      <AdaAmount value={value} context="signing" />
    );
  return (
    <div className="space-y-space-4 type-body-small">
      <Badge kind="neutral" outlined={pending}>
        {t(tally.state)}
      </Badge>
      <p>{t('question')}</p>
      {tally.state === 'live' && <p>{t('liveNote')}</p>}
      {pending ? (
        <p>{t('pendingNote')}</p>
      ) : (
        <>
          <p className="type-label">{t(final ? 'results' : 'tally')}</p>
          <svg
            data-testid="poll-bar"
            aria-hidden="true"
            viewBox="0 0 100 8"
            className="border-border-control h-3 w-full overflow-hidden rounded border"
            preserveAspectRatio="none"
          >
            <rect
              data-side="yes"
              x="0"
              y="0"
              height="8"
              width={tally.yes.sharePercent ?? '0'}
              className="fill-action-primary"
            />
            <rect
              data-side="no"
              x={100 - Number(tally.no.sharePercent ?? 0)}
              y="0"
              height="8"
              width={tally.no.sharePercent ?? '0'}
              className="fill-text-secondary stroke-text-primary"
              strokeWidth="1"
              strokeDasharray="2 1"
            />
          </svg>
          <div
            data-table-scroll
            role="region"
            tabIndex={0}
            aria-label={t('results')}
          >
            <table className="w-full min-w-[24rem] table-fixed">
              <caption className="sr-only">{t('results')}</caption>
              <thead>
                <tr>
                  {(['response', 'share', 'count', 'power'] as const).map(
                    (k) => (
                      <th className={cell} scope="col" key={k}>
                        {t(k)}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {(['yes', 'no'] as const).map((key) => (
                  <tr
                    key={key}
                    className="[&>*]:border-border-subtle [&>*]:border-t"
                  >
                    <th className={cell} scope="row">
                      {t(key)}
                    </th>
                    <td className={cell}>{number(tally[key].sharePercent)}</td>
                    <td className={cell}>{format.number(tally[key].count)}</td>
                    <td className={cell}>{power(tally[key].powerAda)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>{t('basis')}</p>
          <p>{t('knownOnly')}</p>
          <p>
            {t('unknownPower', {
              count: tally.yes.unknownPowerCount + tally.no.unknownPowerCount,
            })}
          </p>
        </>
      )}
      <p>{t('total', { count: tally.yes.count + tally.no.count })}</p>
      {!pending && (
        <p>
          {t('totalPower')}: {power(tally.totalPowerAda)}
        </p>
      )}
      {tally.state === 'live' && (
        <p className="text-text-secondary">{t('liveSnapshot')}</p>
      )}
      {final && (
        <div className="space-y-space-2 text-text-secondary">
          <p className="type-label">{t('provenance')}</p>
          <p className="wrap-anywhere">
            {t('snapshot', { snapshot: tally.snapshot ?? t('unknown') })}
          </p>
          {tally.snapshotReference && (
            <>
              <p className="wrap-anywhere">
                {tally.snapshotReference.source} ·{' '}
                {t('epoch', { epoch: tally.snapshotReference.epoch })}
              </p>
              <DateValue value={tally.snapshotReference.capturedAt} />
            </>
          )}
        </div>
      )}
      <Collapsible defaultOpen={showResponses}>
        <CollapsibleTrigger
          className={`type-label text-action-primary min-h-11 text-start underline ${focusRing}`}
        >
          {t('seeResponses')}
        </CollapsibleTrigger>
        <CollapsiblePanel>
          <div className="space-y-space-3 pt-space-3 min-w-0">
            <h3 className="type-title-sm">{t('responses')}</h3>
            {tally.responders.length ? (
              <ul className="space-y-space-3" aria-label={t('responses')}>
                {tally.responders.map((row) => (
                  <li
                    key={row.id}
                    className="border-border-subtle rounded-small p-space-3 space-y-space-2 min-w-0 border"
                  >
                    <p className="type-label wrap-anywhere" translate="no">
                      {row.drepId}
                    </p>
                    <dl className="space-y-space-2">
                      <div>
                        <dt className="text-text-secondary">{t('response')}</dt>
                        <dd>{t(responseKey(row.withdrawn, row.vote))}</dd>
                      </div>
                      {!pending && !row.withdrawn && (
                        <>
                          <div>
                            <dt className="text-text-secondary">
                              {t('power')}
                            </dt>
                            <dd>{power(row.powerAda)}</dd>
                          </div>
                          <div>
                            <dt className="text-text-secondary">
                              {t('share')}
                            </dt>
                            <dd>{number(row.sharePercent)}</dd>
                          </div>
                        </>
                      )}
                      {row.createdAt && (
                        <div>
                          <dt className="text-text-secondary">
                            {t('respondedAt')}
                          </dt>
                          <dd>
                            <DateValue value={row.createdAt} />
                          </dd>
                        </div>
                      )}
                    </dl>
                  </li>
                ))}
              </ul>
            ) : (
              <p>{t('noResponses')}</p>
            )}
          </div>
        </CollapsiblePanel>
      </Collapsible>
    </div>
  );
}

function responseKey(
  withdrawn: boolean | undefined,
  vote: boolean,
): 'withdrawn' | 'yes' | 'no' {
  if (withdrawn) return 'withdrawn';
  return vote ? 'yes' : 'no';
}
