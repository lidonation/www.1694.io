'use client';
import { useId } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/Badge';
import { Link } from '@/components/ui/Link';
import { AdaAmount, DateValue } from '@/components/formatting/Values';
import type { MemberRequest } from '@/lib/memberRequest';

type Kpi = MemberRequest['kpis'][number];

export function Usd({ value, digits = 0 }: { value: number; digits?: number }) {
  const format = useFormatter();
  return (
    <>
      {format.number(value, {
        style: 'currency',
        currency: 'USD',
        maximumFractionDigits: digits,
      })}
    </>
  );
}

function KpiValue({ value, unit }: { value: Kpi['start']; unit: Kpi['unit'] }) {
  const format = useFormatter();
  const t = useTranslations('memberRequests');
  if (value === null) return <>{t('kpiMissing')}</>;
  if (typeof value === 'string') return <>{value}</>;
  if (unit === 'usd') return <Usd value={value} />;
  if (unit === 'ada') return <AdaAmount value={value} />;
  if (unit === 'km')
    return (
      <>
        {format.number(value, {
          style: 'unit',
          unit: 'kilometer',
          maximumFractionDigits: 0,
        })}
      </>
    );
  return <>{format.number(value, { maximumFractionDigits: 0 })}</>;
}

/** What a card says about a request: dollars asked and how members voted. */
export function MemberRequestFigures({ request }: { request: MemberRequest }) {
  const t = useTranslations('memberRequests');
  return (
    <dl className="gap-space-3 flex flex-col">
      <div>
        <dt className="type-label text-text-secondary">{t('requested')}</dt>
        <dd className="type-body">
          <Usd value={request.usd} />
        </dd>
      </div>
      <div>
        <dt className="type-label text-text-secondary">{t('memberVote')}</dt>
        <dd className="type-body">{t('votes', request.votes)}</dd>
      </div>
    </dl>
  );
}

export function MemberRequestOutcome({ request }: { request: MemberRequest }) {
  const t = useTranslations('memberRequests');
  return (
    <Badge kind={request.outcome === 'paid' ? 'success' : 'neutral'} outlined>
      {t(`outcome.${request.outcome}`)}
    </Badge>
  );
}

export function MemberRequestDetails({ request }: { request: MemberRequest }) {
  const t = useTranslations('memberRequests');
  const kpiId = useId();
  const hasLatest = request.kpis.some((kpi) => kpi.latest !== null);
  const cell = 'p-space-3 text-end';
  return (
    <section aria-label={t('title')} className="space-y-space-6">
      <div className="space-y-space-3">
        <h2 className="type-title-md">{t('title')}</h2>
        <MemberRequestOutcome request={request} />
        <p>{request.summary}</p>
        {request.outcome !== 'paid' && (
          <p className="type-body-small text-text-secondary">
            {t(`outcomeDetail.${request.outcome}`)}
          </p>
        )}
      </div>
      <MemberRequestFigures request={request} />
      {request.payoutPriceUsd !== null && (
        <p className="type-body-small text-text-secondary">
          {t.rich('payoutPrice', {
            price: () => <Usd value={request.payoutPriceUsd ?? 0} digits={5} />,
          })}
        </p>
      )}
      <ul className="gap-space-4 flex flex-wrap">
        {request.links.map((link) => (
          <li key={link.url}>
            <Link external href={link.url}>
              {t(`link.${link.kind}`)}
            </Link>
          </li>
        ))}
      </ul>
      {request.kpis.length > 0 && (
        <div className="space-y-space-3">
          <h3 id={kpiId} className="type-title-sm">
            {t('kpis')}
          </h3>
          <div
            data-table-scroll
            role="region"
            tabIndex={0}
            aria-labelledby={kpiId}
            className="border-border-subtle rounded-large min-w-0 border"
          >
            <table className="w-full min-w-[480px] text-start">
              <thead className="bg-surface-sunken">
                <tr>
                  <th scope="col" className="type-label p-space-3 text-start">
                    {t('kpi')}
                  </th>
                  <th scope="col" className={`type-label ${cell}`}>
                    {t('kpiStart')}
                  </th>
                  <th scope="col" className={`type-label ${cell}`}>
                    {t('kpiTarget')}
                  </th>
                  {hasLatest && (
                    <th scope="col" className={`type-label ${cell}`}>
                      {t('kpiLatest')}
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {request.kpis.map((kpi) => (
                  <tr key={kpi.label} className="border-border-subtle border-t">
                    <th
                      scope="row"
                      className="type-body p-space-3 text-start font-normal"
                    >
                      {kpi.label}
                    </th>
                    <td className={cell}>
                      <KpiValue value={kpi.start} unit={kpi.unit} />
                    </td>
                    <td className={cell}>
                      <KpiValue value={kpi.target} unit={kpi.unit} />
                    </td>
                    {hasLatest && (
                      <td className={cell}>
                        <KpiValue value={kpi.latest} unit={kpi.unit} />
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {request.kpiSource && (
            <p className="type-caption text-text-secondary">
              {t('kpiNote')}{' '}
              <Link external href={request.kpiSource.url}>
                {request.kpiSource.name}
              </Link>{' '}
              · <DateValue value={request.kpiSource.readAt} hideEpoch />
            </p>
          )}
        </div>
      )}
    </section>
  );
}
