'use client';

import { useId, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { GlobalSearch } from '@/components/search/GlobalSearch';
import {
  accountDestinations,
  headerDestinations as routes,
} from '@/components/layout/header.types';
import { Link } from '@/components/ui/Link';
import { openSurveyRows, surveyPath } from '@/components/surveys/surveyRows';
import { PATHS } from '@/constants/paths';
import { usePublicOpenRows } from '@/hooks/usePublicOpenRows';
import { useGetDRepsQuery } from '@/hooks/useGetDRepsQuery';
import { drepListName } from '@/lib/drepListIdentity';
import { analyticsHref } from '@/lib/analyticsAddress';
import { parseSurveyListParams } from '@/lib/surveyListParams';
import { getSurveys } from '@/services/requests/surveys';

const WIDGET_ROWS = 3;

type Item = { href: string; label: string; note?: string };

function LinkList({ items }: { items: Item[] }) {
  return (
    <ul className="min-w-0">
      {items.map((item) => (
        <li
          key={item.href}
          className="border-border-subtle py-space-3 border-b last:border-b-0"
        >
          <Link href={item.href}>{item.label}</Link>
          {item.note ? (
            <p className="type-body-small text-text-secondary wrap-anywhere">
              {item.note}
            </p>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="border-border-subtle bg-surface-raised rounded-large p-space-5 min-w-0 border">
      <h4 className="type-title-sm mb-space-2">{title}</h4>
      {children}
    </div>
  );
}

// A recovery page never reports its own widget failures: a panel with nothing
// to list is left out and the links beside it still work.
function ListPanel({ title, items }: { title: string; items: Item[] }) {
  if (!items.length) return null;
  return (
    <Panel title={title}>
      <LinkList items={items} />
    </Panel>
  );
}

function DRepPanel() {
  const t = useTranslations('system.goals');
  const { DReps } = useGetDRepsQuery(undefined, 1);
  const items = (DReps?.data ?? [])
    .flatMap((drep: { view?: string; given_name?: string | null }) => {
      const name = drepListName(drep.given_name);
      return drep.view && name
        ? [{ href: accountDestinations.profile(drep.view), label: name }]
        : [];
    })
    .slice(0, WIDGET_ROWS);
  return <ListPanel title={t('drepsToExplore')} items={items} />;
}

function ClosingSoonPanel() {
  const t = useTranslations('system.goals');
  const format = useFormatter();
  const { data } = usePublicOpenRows();
  const items = (data ?? []).slice(0, WIDGET_ROWS).map((row) => ({
    href: `${routes.onChain}/${encodeURIComponent(row.id)}`,
    label: row.title?.trim() || t('untitledAction'),
    note: row.closesAt
      ? t('closes', {
          date: format.dateTime(new Date(row.closesAt), {
            month: 'short',
            day: 'numeric',
            timeZone: 'UTC',
          }),
        })
      : undefined,
  }));
  return <ListPanel title={t('closingSoon')} items={items} />;
}

function SurveyPanel() {
  const t = useTranslations('system.goals');
  const { data } = useQuery({
    queryKey: ['not-found', 'open-surveys'],
    queryFn: async ({ signal }) => {
      const result = await getSurveys(
        parseSurveyListParams({ status: 'open' }),
        { signal },
      );
      return result.kind === 'ok' ? openSurveyRows(result.data.data) : [];
    },
    retry: false,
    staleTime: 60_000,
  });
  const items = (data ?? []).slice(0, WIDGET_ROWS).map((row) => ({
    href: surveyPath(row),
    label: row.title?.trim() || t('untitledSurvey'),
  }));
  return <ListPanel title={t('openSurveys')} items={items} />;
}

function Goal({
  title,
  body,
  links,
  children,
}: {
  title: string;
  body: string;
  links: Item[];
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className="border-border-subtle gap-space-5 py-space-6 grid min-w-0 border-t md:grid-cols-[1fr_1fr_1.4fr]"
    >
      <div className="min-w-0">
        <h3 id={id} className="type-title-sm">
          {title}
        </h3>
        <p className="type-body text-text-secondary mt-space-2">{body}</p>
      </div>
      <LinkList items={links} />
      {children}
    </section>
  );
}

export function NotFoundSearch() {
  return (
    <div className="mt-space-5">
      <GlobalSearch />
    </div>
  );
}

export function NotFoundGoals() {
  const t = useTranslations('system.goals');
  const link = (key: string, href: string): Item => ({
    href,
    label: t(`link.${key}`),
  });
  return (
    <div className="mt-space-8" data-not-found-goals>
      <h2 className="type-title-lg mb-space-5">{t('title')}</h2>
      <Goal
        title={t('delegate.title')}
        body={t('delegate.body')}
        links={[
          link('directory', routes.dreps),
          link('delegation', analyticsHref('delegation')),
        ]}
      >
        <DRepPanel />
      </Goal>
      <Goal
        title={t('follow.title')}
        body={t('follow.body')}
        links={[
          link('actions', routes.onChain),
          link('proposals', routes.offChain),
        ]}
      >
        <ClosingSoonPanel />
      </Goal>
      <Goal
        title={t('takePart.title')}
        body={t('takePart.body')}
        links={[
          link('votingCenter', accountDestinations.votingCenter),
          link('register', PATHS.registerDrep),
        ]}
      >
        <SurveyPanel />
      </Goal>
      <Goal
        title={t('understand.title')}
        body={t('understand.body')}
        links={[
          link('aboutDreps', routes.aboutDreps),
          link('cip1694', routes.cip1694),
        ]}
      >
        <Panel title={t('constitution')}>
          <p className="type-body text-text-secondary mb-space-3">
            {t('constitutionBody')}
          </p>
          <Link href={routes.constitution}>{t('readConstitution')}</Link>
        </Panel>
      </Goal>
    </div>
  );
}
