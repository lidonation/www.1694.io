import { useId } from 'react';
import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/Badge';
import { raisedPanel as panel } from '@/components/ui/classes';
import type { MboGroupDetail } from '@/lib/mboGroupDetail';
import { MboSourceLine } from './MboSourceLine';

const metricLabels = new Map<
  string,
  | 'budgetsAdministered'
  | 'adaReturned'
  | 'adaAdministered'
  | 'distribution'
  | 'projects'
>([
  ['budgets_administered', 'budgetsAdministered'],
  ['ada_returned_to_treasury', 'adaReturned'],
  ['ada_administered', 'adaAdministered'],
  ['distributed', 'distribution'],
  ['projects', 'projects'],
] as const);

export function MboReportedFigures({
  detail,
  hasCycleFigures,
}: {
  detail: MboGroupDetail;
  hasCycleFigures: boolean;
}) {
  const t = useTranslations('mboDetail');
  const id = useId();
  const { process, reportedFigures } = detail;
  if (!reportedFigures.length && process.status !== 'dates-unconfirmed')
    return null;

  const coverageSources =
    !reportedFigures.length && process.status === 'dates-unconfirmed'
      ? detail.provenance.sources.filter((source) =>
          process.mechanism?.recordedAt.some(({ url }) => url === source.url),
        )
      : [];
  return (
    <section aria-labelledby={id} className="gap-space-3 flex min-w-0 flex-col">
      <h2 id={id} className="type-title-lg">
        {t('groupFigures.title')}
      </h2>
      {!hasCycleFigures && (
        <p className="type-body-small text-text-secondary">
          {t('groupFigures.incomplete')}
        </p>
      )}
      {reportedFigures.length > 0 ? (
        <>
          <p className="type-body-small text-text-secondary">
            {t('comparisonScope')}
          </p>
          <ul className="gap-space-3 flex flex-col">
            {reportedFigures.map(
              ({ metric, value, url, sourceName, readAt, note }) => {
                const label = metricLabels.get(metric);
                return (
                  <li
                    key={JSON.stringify([metric, value, url, readAt])}
                    className={`${panel} gap-space-2 flex min-w-0 flex-col items-start wrap-anywhere`}
                  >
                    <h3 className="type-title-sm">
                      {label
                        ? t(`groupFigures.${label}`)
                        : metric.replaceAll('_', ' ')}
                    </h3>
                    <Badge kind="neutral">{t('reported')}</Badge>
                    <q
                      cite={url}
                      lang="en"
                      translate="no"
                      className="type-body"
                    >
                      {value}
                    </q>
                    <MboSourceLine
                      url={url}
                      label={sourceName}
                      readAt={readAt}
                      note={note}
                    />
                  </li>
                );
              },
            )}
          </ul>
        </>
      ) : (
        coverageSources.map(({ key, ...source }) => (
          <MboSourceLine key={key} {...source} />
        ))
      )}
    </section>
  );
}
