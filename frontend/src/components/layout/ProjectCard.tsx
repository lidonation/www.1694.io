'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { ReportButton } from '@/components/reports/ReportProvider';
import { useReportTotals } from '@/components/reports/ReportForm';
import { ChangeBadge } from '@/components/roadmap/ChangeBadge';
import { useActivitySummary } from '@/components/roadmap/projectActivity';
import { Link } from '@/components/ui/Link';
import { cx, raisedPanel } from '@/components/ui/classes';
import { ProjectWeeks } from './ProjectWeeks';

const strong = (chunks: React.ReactNode) => (
  <strong className="text-text-primary">{chunks}</strong>
);

/** What the project is doing, and the way to tell the team something. */
export function ProjectCard() {
  const t = useTranslations('footer.contribution.feedback');
  const format = useFormatter();
  const activity = useActivitySummary();
  const { data: totals } = useReportTotals();
  const summary = activity.data?.data;
  return (
    <article
      className={cx(
        raisedPanel,
        'gap-space-5 flex flex-col [overflow-wrap:anywhere]',
      )}
    >
      <h3 className="type-title-sm text-text-primary">{t('title')}</h3>
      {summary ? (
        <>
          <dl className="type-body-small gap-space-3 grid grid-cols-3">
            {(
              [
                ['newCount', summary.new],
                ['fixedCount', summary.fixed],
                ['activeCount', summary.active],
              ] as const
            ).map(([key, count]) => (
              <div key={key} className="flex flex-col-reverse justify-end">
                <dt>{t(key, { count })}</dt>
                <dd className="type-title-lg text-text-primary">
                  {format.number(count)}
                </dd>
              </div>
            ))}
          </dl>
          <ProjectWeeks weeks={summary.weeks} label={t('weekly')} />
          {summary.latest.length > 0 && (
            <div>
              <h4 className="type-label text-text-primary">
                {t('justShipped')}
              </h4>
              <ul className="type-body-small mt-space-2">
                {summary.latest.map(({ kind, title, url }) => (
                  <li
                    key={url}
                    className="border-border-subtle space-x-space-2 py-space-2 border-t"
                  >
                    <ChangeBadge kind={kind}>{t(kind)}</ChangeBadge>
                    <span lang="en" className="text-text-primary">
                      {title}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      ) : (
        <p className="type-body-small">
          {!activity.isPending && t('figuresUnavailable')}
        </p>
      )}
      {totals && 'counts' in totals && (
        <div className="type-body-small">
          <h4 className="type-label text-text-primary">{t('fromVisitors')}</h4>
          <p className="mt-space-1">
            {t.rich('totals', {
              total: totals.counts.total,
              open: totals.counts.open,
              closed: totals.counts.closed,
              b: strong,
            })}
          </p>
        </div>
      )}
      <div className="space-y-space-3 mt-auto">
        <ReportButton fullWidth />
        <div className="type-body-small gap-space-2 flex flex-wrap items-center justify-between">
          <Link href="/roadmap">{t('seeAll')}</Link>
          {activity.data && (
            <span className="type-caption">
              {t('updated', {
                date: format.dateTime(new Date(activity.data.refreshedAt), {
                  dateStyle: 'medium',
                }),
              })}
            </span>
          )}
        </div>
      </div>
    </article>
  );
}
