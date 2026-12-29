'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/Badge';
import { Link } from '@/components/ui/Link';
import { Table, type TableColumn } from '@/components/ui/Table';
import { actionAnchorLink } from '@/lib/governanceActionAnchor';
import type { CommitteeReview } from '@/services/requests/committeeReview';

type Member = CommitteeReview['members'][number];
type Choice = NonNullable<Member['vote']>['choice'];

const choiceBadge = {
  yes: 'success',
  no: 'danger',
  abstain: 'neutral',
} as const satisfies Record<Choice, string>;

export function CommitteeMemberVotes({
  data,
}: {
  data: CommitteeReview | null | undefined;
}) {
  const t = useTranslations('votingCenter.committeeReview');
  const choices = useTranslations('votesTab');
  const format = useFormatter();
  const voted = data
    ? data.counts.yes + data.counts.no + data.counts.abstain
    : 0;
  const threshold = data?.threshold;
  const columns: TableColumn<Member>[] = [
    {
      key: 'member',
      header: t('member'),
      width: '43%',
      cell: (row) => (
        <div className="gap-space-2 flex flex-wrap items-center">
          <span
            className={row.name ? 'wrap-anywhere' : 'font-mono wrap-anywhere'}
          >
            {row.name ?? <bdi>{row.credential}</bdi>}
          </span>
          {row.own && <Badge kind="neutral">{t('you')}</Badge>}
        </div>
      ),
    },
    {
      key: 'vote',
      header: t('vote'),
      width: '18%',
      cell: (row) =>
        row.vote ? (
          <Badge kind={choiceBadge[row.vote.choice]}>
            {choices(row.vote.choice)}
          </Badge>
        ) : (
          t('notVoted')
        ),
    },
    {
      key: 'date',
      header: t('date'),
      width: '19%',
      fallback: '—',
      cell: (row) =>
        row.vote?.date ? (
          <time dateTime={row.vote.date}>
            {format.dateTime(new Date(row.vote.date), { dateStyle: 'medium' })}
          </time>
        ) : null,
    },
    {
      key: 'rationale',
      header: t('rationale'),
      fallback: '—',
      cell: (row) => {
        const link = actionAnchorLink(row.vote?.rationale ?? null);
        return (
          link && (
            <Link href={link.href} external>
              {t('readRationale')}
            </Link>
          )
        );
      },
    },
  ];
  return (
    <section className="gap-space-4 grid min-w-0">
      <h2 className="type-title-sm">{t('title')}</h2>
      <div
        role="status"
        className="type-body-small text-text-secondary gap-space-2 grid"
      >
        {data === undefined && t('loading')}
        {data === null && t('unavailable')}
        {data && (
          <>
            <p className="type-body-strong text-text-primary">
              {t('count', { voted, total: data.members.length })}
            </p>
            <p>{t('split', data.counts)}</p>
            {voted === 0 && <p>{t('noVotes')}</p>}
            {threshold?.kind === 'required' && (
              <>
                <p>
                  {threshold.denominator === 0 && threshold.yesNeeded > 0
                    ? t('emptyDenominator')
                    : t('needed', {
                        yes: threshold.yesNeeded,
                        total: threshold.denominator,
                        quorum: format.number(threshold.quorum, {
                          style: 'percent',
                          maximumFractionDigits: 2,
                        }),
                      })}
                </p>
                <p>{t('rule')}</p>
              </>
            )}
            {threshold?.kind === 'below-minimum' && (
              <p>{t('belowMinimum', threshold)}</p>
            )}
            {threshold?.kind === 'not-required' && <p>{t('notRequired')}</p>}
            {threshold?.kind === 'unavailable' && (
              <p>{t('thresholdUnavailable')}</p>
            )}
          </>
        )}
      </div>
      {!!data?.members.length && (
        <Table
          caption={t('title')}
          columns={columns}
          rows={data.members}
          getRowKey={(member) => member.credential}
        />
      )}
    </section>
  );
}
