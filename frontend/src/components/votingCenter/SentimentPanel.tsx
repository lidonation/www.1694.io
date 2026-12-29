'use client';

import { useId } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { z } from 'zod';
import { moneyValues } from '@/components/formatting/Money';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { choice, type Choice } from '@/services/requests/votingCenter';

const count = z.number().int().nonnegative();
const lovelace = z.string().regex(/^\d+$/);
const counts = z.object({ yes: count, no: count, abstain: count });
export const sentimentPanelData = z.object({
  epoch: count,
  delegators: count,
  signals: count,
  counts,
  stakeLovelace: z.object({ yes: lovelace, no: lovelace, abstain: lovelace }),
  signalledLovelace: lovelace,
  delegatedLovelace: lovelace,
  otherRespondents: count,
  confidence: z.enum(['high', 'medium', 'low']).nullable(),
  flags: z.object({
    disagreement: z.object({ headcount: choice, stake: choice }).nullable(),
    closeLeadPoints: z.number().min(0).lt(5).nullable(),
    differs: z.object({ vote: choice, headcount: choice }).nullable(),
  }),
  trend: z.array(z.object({ epoch: count, counts })),
});
type Data = z.infer<typeof sentimentPanelData>;
const choices = choice.options;
const confidenceBadge = {
  high: 'success',
  medium: 'neutral',
  low: 'warning',
} as const;

function share(part: bigint | number, total: bigint | number) {
  const n = BigInt(total);
  return n === BigInt(0)
    ? 0
    : Number((BigInt(part) * BigInt(2000) + n) / (n * BigInt(2))) / 1000;
}

export function SentimentPanel({
  data,
  audience = 'drep',
  measuredAmong,
}: {
  data: Data | null;
  audience?: 'drep' | 'pool' | 'network';
  measuredAmong?: number;
}) {
  const heading = useId();
  const t = useTranslations('votingCenter.sentiment');
  const audienceCopy = useTranslations('votingCenter.actionSentiment');
  const label = useTranslations('votingCenter.choice');
  const format = useFormatter();
  const countText = (value: number | bigint) => format.number(value);
  const percent = (value: number) =>
    format.number(value, {
      style: 'percent',
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    });
  const flagged = data?.flags;
  const shared = useTranslations('votingCenter');
  // Shares are of the signals counted (spec 20, section 7.1).
  const headcount = ({ counts, signals }: Data, key: Choice) => ({
    value: countText(counts[key]),
    share: percent(share(counts[key], signals)),
  });
  const stake = ({ stakeLovelace, signalledLovelace }: Data, key: Choice) => ({
    ...moneyValues({
      value: { lovelace: stakeLovelace[key], context: 'headline' },
    }),
    share: percent(
      share(BigInt(stakeLovelace[key]), BigInt(signalledLovelace)),
    ),
  });
  const network = audience === 'network';
  const confidence = data && data.signals > 0 ? data.confidence : null;
  const participation = data && [
    t('participation', {
      signals: data.signals,
      delegators: data.delegators,
      share: percent(share(data.signals, data.delegators)),
    }),
    t.rich('stake', {
      ...moneyValues({
        signalled: { lovelace: data.signalledLovelace, context: 'headline' },
        delegated: { lovelace: data.delegatedLovelace, context: 'headline' },
      }),
      share: percent(
        share(BigInt(data.signalledLovelace), BigInt(data.delegatedLovelace)),
      ),
    }),
  ];
  return (
    <section
      aria-labelledby={heading}
      className="gap-space-4 @container flex min-w-0 flex-col"
    >
      <div className="gap-x-space-3 gap-y-space-1 flex flex-wrap items-center">
        <h2 id={heading} className="type-title-md">
          {audience === 'drep' ? t('heading') : audienceCopy(audience)}
        </h2>
        {network && confidence && (
          <Badge kind={confidenceBadge[confidence]}>
            {t(`confidence.${confidence}.label`)}
          </Badge>
        )}
        {network && data && (
          <span className="type-caption text-text-secondary ms-auto">
            {shared('epoch', { epoch: data.epoch })}
          </span>
        )}
      </div>
      {!data ? (
        <Alert kind="warning" title={t('unavailable.title')}>
          {t('unavailable.body')}
        </Alert>
      ) : (
        <>
          {audience !== 'drep' && measuredAmong !== undefined && (
            <p>
              {audienceCopy(audience === 'pool' ? 'poolBase' : 'networkBase', {
                count: measuredAmong,
              })}
            </p>
          )}
          {data.signals === 0 && <p>{shared('noSignals')}</p>}
          {!network &&
            participation?.map((metric, index) => <p key={index}>{metric}</p>)}
          {data.signals > 0 && (
            <>
              {!network && confidence && (
                <div>
                  <p className="font-semibold">
                    {t(`confidence.${confidence}.label`)}
                  </p>
                  <p>{t(`confidence.${confidence}.rule`)}</p>
                </div>
              )}
              {flagged?.disagreement && (
                <Alert
                  kind="warning"
                  title={t('disagreement.title')}
                  announce={false}
                >
                  {t('disagreement.body', {
                    headcount: label(flagged.disagreement.headcount),
                    stake: label(flagged.disagreement.stake),
                  })}
                </Alert>
              )}
              {flagged && flagged.closeLeadPoints !== null && (
                <Alert
                  kind="warning"
                  title={shared('tooClose')}
                  announce={false}
                >
                  {/* One decimal would round 4.95 or more up to 5, which is not close. */}
                  {flagged.closeLeadPoints >= 4.95
                    ? t('closeLeadUnderFive')
                    : t('closeLead', {
                        points: Math.round(flagged.closeLeadPoints * 10) / 10,
                      })}
                </Alert>
              )}
              {flagged?.differs && (
                <Alert
                  kind="warning"
                  title={
                    audience === 'network'
                      ? audienceCopy('differs')
                      : t('differs.title')
                  }
                  announce={false}
                >
                  {t('differs.body', {
                    vote: label(flagged.differs.vote),
                    headcount: label(flagged.differs.headcount),
                  })}
                </Alert>
              )}
              {network ? (
                <div className="gap-space-5 grid @min-[640px]:grid-cols-2">
                  <SentimentRing
                    title={t('columns.headcount')}
                    values={choices.map((key) => BigInt(data.counts[key]))}
                    rows={choices.map((key) => ({
                      label: label(key),
                      ...headcount(data, key),
                    }))}
                  />
                  <SentimentRing
                    title={t('columns.stake')}
                    values={choices.map((key) =>
                      BigInt(data.stakeLovelace[key]),
                    )}
                    rows={choices.map((key) => ({
                      label: label(key),
                      ...stake(data, key),
                    }))}
                  />
                </div>
              ) : (
                <>
                  <div
                    data-table-scroll
                    role="region"
                    tabIndex={0}
                    aria-label={t('byChoice')}
                    className="hidden @min-[600px]:block"
                  >
                    <table
                      className="w-full min-w-max text-start"
                      aria-label={t('byChoice')}
                    >
                      <thead>
                        <tr>
                          <th scope="col">{t('columns.choice')}</th>
                          <th scope="col">{t('columns.headcount')}</th>
                          <th scope="col">{t('columns.stake')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {choices.map((key) => (
                          <tr
                            key={key}
                            className="border-border-subtle border-t"
                          >
                            <th scope="row" className="py-space-2 text-start">
                              {label(key)}
                            </th>
                            <td>{t('valueShare', headcount(data, key))}</td>
                            <td>{t.rich('valueShare', stake(data, key))}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <dl
                    className="gap-space-3 flex flex-col @min-[600px]:hidden"
                    aria-label={t('byChoice')}
                  >
                    {choices.map((key) => (
                      <div
                        key={key}
                        className="border-border-subtle p-space-3 rounded-medium border"
                      >
                        <dt className="font-semibold">{label(key)}</dt>
                        <dd>{t('headcountValue', headcount(data, key))}</dd>
                        <dd>{t.rich('stakeValue', stake(data, key))}</dd>
                      </div>
                    ))}
                  </dl>
                </>
              )}
            </>
          )}
          {network && participation && (
            <div className="bg-surface-sunken rounded-medium gap-space-2 p-space-3 @min-[540px]:gap-x-space-5 grid @min-[540px]:grid-cols-2">
              {participation.map((metric, index) => (
                <p key={index} className="type-body-strong wrap-anywhere">
                  {metric}
                </p>
              ))}
              {confidence && (
                <p className="type-caption text-text-secondary @min-[540px]:col-span-2">
                  {t(`confidence.${confidence}.rule`)}
                </p>
              )}
            </div>
          )}
          {network && data.signals > 0 && data.trend.length > 0 && (
            <Trend points={data.trend} chart />
          )}
          <p className="type-caption text-text-secondary">
            {t('weighting', { epoch: data.epoch })}
          </p>
          <p>{t('others', { count: data.otherRespondents })}</p>
          {!network && data.signals > 0 && data.trend.length > 0 && (
            <Trend points={data.trend} />
          )}
        </>
      )}
    </section>
  );
}

const fill = {
  yes: 'fill-status-success',
  no: 'fill-status-danger',
  abstain: 'fill-border-control',
};
const stroke = {
  yes: 'stroke-status-success',
  no: 'stroke-status-danger',
  abstain: 'stroke-border-control',
};

// The centre repeats the first row (Yes), so it always matches the list.
function SentimentRing({
  title,
  values,
  rows,
}: {
  title: string;
  values: bigint[];
  rows: { label: string; value: string; share: string }[];
}) {
  const zero = BigInt(0);
  const total = values.reduce((sum, value) => sum + value, zero);
  const arc = (value: bigint) =>
    total ? Number((value * BigInt(1_000_000)) / total) / 10_000 : 0;
  return (
    <div className="gap-space-3 grid min-w-0">
      <h3 className="type-title-sm">{title}</h3>
      <div className="gap-space-3 flex flex-wrap items-center justify-center">
        <div
          className="relative aspect-square w-28 shrink-0"
          aria-hidden="true"
        >
          <svg
            viewBox="0 0 100 100"
            className="size-full -rotate-90"
            fill="none"
            strokeWidth="12"
            focusable="false"
          >
            <circle cx="50" cy="50" r="44" className="stroke-border-subtle" />
            {choices.map((key, index) => {
              const offset = values
                .slice(0, index)
                .reduce((sum, part) => sum + part, zero);
              const length = arc(offset + values[index]) - arc(offset);
              return (
                length > 0 && (
                  <circle
                    key={key}
                    cx="50"
                    cy="50"
                    r="44"
                    pathLength="100"
                    strokeDasharray={`${length} 100`}
                    strokeDashoffset={-arc(offset)}
                    className={stroke[key]}
                  />
                )
              );
            })}
          </svg>
          <div className="absolute inset-0 grid place-content-center text-center">
            <span className="type-body-strong tabular-nums">
              {rows[0].share}
            </span>
            <span className="type-caption text-text-secondary">
              {rows[0].label}
            </span>
          </div>
        </div>
        <dl
          aria-label={title}
          className="divide-border-subtle min-w-32 flex-1 divide-y"
        >
          {choices.map((key, index) => (
            <div
              key={key}
              className="gap-x-space-2 py-space-2 flex flex-wrap items-baseline justify-between"
            >
              <dt className="type-body-small gap-space-2 flex items-center">
                <svg
                  aria-hidden="true"
                  focusable="false"
                  viewBox="0 0 8 8"
                  className="size-2 shrink-0"
                >
                  <rect width="8" height="8" rx="2" className={fill[key]} />
                </svg>
                {rows[index].label}
              </dt>
              <dd className="type-caption text-text-secondary wrap-anywhere">
                {rows[index].value}{' '}
                <b className="text-text-primary tabular-nums">
                  {rows[index].share}
                </b>
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}

export function Trend({
  points,
  chart = false,
}: {
  points: Data['trend'];
  chart?: boolean;
}) {
  const t = useTranslations('votingCenter.sentiment.trend');
  const label = useTranslations('votingCenter.choice');
  const format = useFormatter();
  const total = (point: Data['trend'][number]) =>
    choices.reduce((sum, key) => sum + point.counts[key], 0);
  const max = points.reduce((top, point) => Math.max(top, total(point)), 1);
  return (
    <section
      className={
        chart
          ? 'border-border-subtle gap-space-2 pt-space-4 flex min-w-0 flex-col border-t'
          : 'gap-space-2 flex min-w-0 flex-col'
      }
    >
      <h3 className="type-title-sm">{t(chart ? 'table' : 'heading')}</h3>
      <p className={chart ? 'type-caption text-text-secondary' : undefined}>
        {t('summary')}
      </p>
      <ul className="gap-space-3 flex flex-wrap" aria-hidden="true">
        {choices.map((key) => (
          <li key={key} className="gap-space-1 flex items-center">
            <svg className="size-3" viewBox="0 0 1 1" focusable="false">
              <rect width="1" height="1" className={fill[key]} />
            </svg>
            {label(key)}
          </li>
        ))}
      </ul>
      <div
        className={
          chart
            ? 'gap-x-space-1 gap-y-space-3 flex flex-wrap'
            : 'gap-space-3 flex flex-wrap'
        }
        aria-hidden="true"
      >
        {points.map((point) => (
          <div
            key={point.epoch}
            className={
              chart
                ? 'bg-surface-sunken px-space-1 pt-space-2 pb-space-1 rounded-small flex max-w-36 min-w-16 flex-1 flex-col items-center'
                : 'flex flex-col items-center'
            }
          >
            <svg
              className={chart ? 'h-24 w-2/3 max-w-12' : 'h-24 w-8'}
              viewBox={`0 0 1 ${max}`}
              preserveAspectRatio="none"
              focusable="false"
            >
              {choices.map((key, index) => (
                <rect
                  key={key}
                  width="1"
                  y={
                    max -
                    choices
                      .slice(0, index + 1)
                      .reduce(
                        (sum, previous) => sum + point.counts[previous],
                        0,
                      )
                  }
                  height={point.counts[key]}
                  className={fill[key]}
                />
              ))}
            </svg>
            <span>{format.number(point.epoch)}</span>
            <span>{t('signals', { count: total(point) })}</span>
          </div>
        ))}
      </div>
      <details>
        <summary className="cursor-pointer">{t('show')}</summary>
        <div
          data-table-scroll
          role="region"
          tabIndex={0}
          aria-label={t('table')}
        >
          <table
            className="w-full min-w-max text-start"
            aria-label={t('table')}
          >
            <thead>
              <tr>
                <th scope="col">{t('epoch')}</th>
                {choices.map((key) => (
                  <th key={key} scope="col">
                    {label(key)}
                  </th>
                ))}
                <th scope="col">{t('total')}</th>
              </tr>
            </thead>
            <tbody>
              {points.map((point) => (
                <tr key={point.epoch}>
                  <th scope="row">{format.number(point.epoch)}</th>
                  {choices.map((key) => (
                    <td key={key}>{format.number(point.counts[key])}</td>
                  ))}
                  <td>{format.number(total(point))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
