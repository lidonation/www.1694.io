'use client';

import { useFormatter, useNow, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { useGetHomeActivityQuery } from '@/hooks/useGetHomeActivityQuery';
import {
  accountDestinations as account,
  headerDestinations as routes,
} from '@/components/layout/header.types';
import { Link as LocaleLink } from '@/navigation';
import { Link } from '@/components/ui/Link';
import { Badge } from '@/components/ui/Badge';
import { Icon } from '@/components/ui/Icon';
import { StatePanel } from '@/components/ui/StatePanel';
import {
  LoadingPlaceholder,
  Skeleton,
} from '@/components/ui/LoadingPlaceholder';
import {
  HOME_ACTIVITY_LIMIT,
  type ActivityItem,
} from '../../../types/activity';
import type { StatusKind } from '@/components/ui/feedback.types';
import { govToolActionUrl } from './govTool';
import './panels.css';

function ActivityRow({ item, now }: { item: ActivityItem; now: Date }) {
  const t = useTranslations('homePanels');
  const format = useFormatter();
  const name = item.drep?.name?.trim() || t('noName');
  let label = t('delegation');
  let kind: StatusKind = 'neutral';
  if (item.kind === 'vote') {
    label = t('voteAbstain');
    if (item.vote === 'yes') {
      label = t('voteYes');
      kind = 'success';
    }
    if (item.vote === 'no') {
      label = t('voteNo');
      kind = 'danger';
    }
  }
  if (item.kind === 'note') {
    label = t('note');
    kind = 'info';
  }
  const timestamp = Date.parse(item.timestamp);
  const knownTime = Number.isFinite(timestamp);
  const actionUrl = item.action && govToolActionUrl(item.action.id);
  const amount = item.amountAda == null ? NaN : Number(item.amountAda);
  const stake = item.stakeAddress;
  const shortStake =
    stake && stake.length > 18
      ? `${stake.slice(0, 9)}…${stake.slice(-6)}`
      : stake;
  let detail: ReactNode = null;
  if (item.kind === 'vote' && item.action) {
    const title = item.action.title || item.action.id;
    detail = (
      <>
        {t('on')}{' '}
        {actionUrl ? (
          <Link external href={actionUrl}>
            {title}
          </Link>
        ) : (
          title
        )}
      </>
    );
  }
  if (item.kind === 'note') detail = `“${item.title || ''}”`;
  if (item.kind === 'delegation') {
    detail = (
      <span title={stake}>
        {Number.isFinite(amount)
          ? t('delegationDetail', {
              amount: format.number(amount, { maximumFractionDigits: 6 }),
              address: shortStake || t('unknownStake'),
            })
          : t('delegationDetailNoAmount', {
              address: shortStake || t('unknownStake'),
            })}
      </span>
    );
  }
  return (
    <li>
      <article className="home-activity-row" data-activity-kind={item.kind}>
        <div className="home-activity-badge">
          <Badge kind={kind}>{label}</Badge>
        </div>
        <div className="min-w-0">
          <h3 className="type-body text-text-primary font-semibold">
            {item.drep ? (
              <LocaleLink
                href={account.profile(item.drep.id)}
                className="home-activity-profile line-clamp-2 wrap-anywhere"
                aria-label={t('viewDrep', { name, id: item.drep.id })}
              >
                {name}
              </LocaleLink>
            ) : (
              name
            )}
          </h3>
          {!item.drep?.name?.trim() && item.drep ? (
            <p className="type-body-small text-text-secondary font-mono wrap-anywhere">
              {item.drep.id}
            </p>
          ) : null}
          <div className="type-body-small text-text-secondary mt-space-1 wrap-anywhere">
            {detail}
          </div>
        </div>
        <p className="home-activity-time type-caption text-text-secondary">
          {knownTime ? (
            <time
              dateTime={item.timestamp}
              title={format.dateTime(timestamp, {
                dateStyle: 'medium',
                timeStyle: 'short',
                timeZone: 'UTC',
              })}
            >
              {format.relativeTime(timestamp, now)}
            </time>
          ) : (
            t('unknownTime')
          )}
          {item.epoch !== null ? (
            <> · {t('epoch', { epoch: item.epoch })}</>
          ) : null}
        </p>
        {item.drep ? (
          <span className="home-activity-arrow" aria-hidden="true">
            <Icon name="arrow-right" size={16} />
          </span>
        ) : null}
      </article>
    </li>
  );
}

export function HomeActivity() {
  const t = useTranslations('homePanels');
  const { data, isLoading, isError, isFetching, refetch } =
    useGetHomeActivityQuery();
  const now = useNow({ updateInterval: 60_000 });
  return (
    <section
      aria-labelledby="home-recent"
      className="min-w-0"
      data-home-activity=""
    >
      <h2
        id="home-recent"
        className="home-section-title type-title-lg text-text-primary"
      >
        {t('recent')}
      </h2>
      <p className="type-body text-text-secondary mt-space-2 mb-space-4">
        {t('recentBody')}
      </p>
      <div className="border-border-subtle bg-surface-raised rounded-large overflow-hidden border">
        {isLoading ? (
          <div className="p-space-5">
            <LoadingPlaceholder label={t('loading')}>
              {Array.from({ length: HOME_ACTIVITY_LIMIT }, (_, index) => (
                <div
                  key={index}
                  data-activity-skeleton=""
                  className="gap-space-3 flex min-h-16 flex-col"
                >
                  <Skeleton className="h-6 w-24" />
                  <Skeleton className="h-5 w-3/4" />
                </div>
              ))}
            </LoadingPlaceholder>
          </div>
        ) : null}
        {!isLoading && isError ? (
          <StatePanel
            title={t('error')}
            actions={[
              {
                variant: 'secondary',
                children: t('retry'),
                disabled: isFetching,
                onClick: () => void refetch(),
              },
            ]}
          >
            {t('errorBody')}
          </StatePanel>
        ) : null}
        {!isLoading && !isError && !data?.items.length ? (
          <StatePanel title={t('empty')}>{t('emptyBody')}</StatePanel>
        ) : null}
        {!isLoading && !isError && data?.items.length ? (
          <ul className="divide-border-subtle divide-y">
            {data.items.map((item) => (
              <ActivityRow
                key={`${item.kind}:${item.id}`}
                item={item}
                now={now}
              />
            ))}
          </ul>
        ) : null}
        <div className="border-border-subtle p-space-5 border-t">
          <Link href={routes.pulse} arrow>
            {t('all')}
          </Link>
        </div>
      </div>
    </section>
  );
}
