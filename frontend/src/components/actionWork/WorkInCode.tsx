'use client';

import { useState } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { ActivityChart } from '@/components/roadmap/ActivityChart';
import { Rows, useDay } from '@/components/roadmap/parts';
import { Badge } from '@/components/ui/Badge';
import { Link } from '@/components/ui/Link';
import { SearchField } from '@/components/ui/SearchField';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { weekStarts } from '@/lib/milestoneTotals';
import type {
  ActionWork,
  FinishedKind,
} from '@/services/requests/governanceActionWork.contract';
import { ActionCard } from '@/components/governance/ActionCard';

type Work = NonNullable<ActionWork['work']>;
/** The open milestone, and the weeks in which something happened to it. */
export type OpenMilestone = { name: string; weeks: ReadonlySet<string> };

const totalKeys = [
  'commits',
  'pullRequestsMerged',
  'issuesClosed',
  'issuesOpen',
  'releases',
] as const;

function Commits({
  data,
  work,
  milestone,
}: {
  data: ActionWork;
  work: Work;
  milestone: OpenMilestone | null;
}) {
  const t = useTranslations('governanceActionWork');
  const format = useFormatter();
  const day = useDay();
  const weeks = weekStarts(work.firstWeek, work.weeklyCommits.length).map(
    (from, index) => ({ from, values: [work.weeklyCommits[index]] }),
  );
  return (
    <ActionCard title={t('code')}>
      <div className="type-body-small text-text-secondary">
        <p>{t('codeLead', { date: day(data.since) })}</p>
        {data.shortened && (
          <p>{t('shortened', { date: day(data.enactedAt) })}</p>
        )}
      </div>
      <ActivityChart
        title={t('code')}
        series={[t('totals.commits')]}
        data={weeks}
        marks={
          milestone
            ? {
                from: milestone.weeks,
                label: t('marked'),
                others: t('otherWeeks'),
                note: milestone.name,
              }
            : undefined
        }
      />
      <dl className="gap-x-space-5 gap-y-space-3 flex flex-wrap">
        {totalKeys.map((key) => (
          <div key={key} className="flex min-w-0 flex-col">
            <dt className="type-caption text-text-secondary">
              {t(`totals.${key}`)}
            </dt>
            <dd className="type-title-sm m-0 tabular-nums">
              {format.number(work.totals[key])}
            </dd>
          </div>
        ))}
      </dl>
    </ActionCard>
  );
}

const kinds: readonly FinishedKind[] = ['issues', 'pullRequests', 'releases'];

function Finished({ work, several }: { work: Work; several: boolean }) {
  const t = useTranslations('governanceActionWork');
  const day = useDay();
  const [kind, setKind] = useState<FinishedKind>('issues');
  const [query, setQuery] = useState('');
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const found = work.finished[kind].filter(({ title, number }) => {
    const text = `${title} ${number === null ? '' : `#${number}`}`;
    return words.every((word) => text.toLowerCase().includes(word));
  });
  return (
    <ActionCard title={t('finished')}>
      <SegmentedControl
        label={t('kind')}
        value={kind}
        onValueChange={setKind}
        options={kinds.map((value) => ({ value, label: t(`kinds.${value}`) }))}
      />
      <SearchField
        label={t('search')}
        placeholder={t('search')}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onClear={() => setQuery('')}
      />
      <p role="status" className="type-body-small text-text-secondary">
        {t('found', { count: found.length })}
      </p>
      <Rows
        key={`${kind} ${query}`}
        empty={t('noneFound')}
        rows={found.map(({ url, title, on, repository }) => ({
          url,
          title,
          end: several ? `${repository} · ${day(on)}` : day(on),
        }))}
      />
    </ActionCard>
  );
}

function StillOpen({ data, work }: { data: ActionWork; work: Work }) {
  const t = useTranslations('governanceActionWork');
  const day = useDay();
  const read = data.repositories.filter((repository) => repository.read);
  return (
    <ActionCard title={t('open')}>
      {work.totals.issuesOpen > 0 && (
        <p className="type-body-small text-text-secondary">
          {t('openLead', { count: work.totals.issuesOpen })}
        </p>
      )}
      <Rows
        empty={t('noneOpen')}
        rows={work.open.map(({ url, title, updatedAt, repository }) => ({
          url,
          title,
          end:
            read.length > 1
              ? `${repository} · ${day(updatedAt)}`
              : day(updatedAt),
        }))}
      />
      {work.totals.issuesOpen > work.open.length &&
        read
          .filter(({ missingSince }) => !missingSince)
          .map(({ name, url }) => (
            <div key={name}>
              <Link href={`${url}/issues`} external>
                <span className="wrap-anywhere">
                  {t('allOpen', { repository: name })}
                </span>
              </Link>
            </div>
          ))}
    </ActionCard>
  );
}

function Sources({ data }: { data: ActionWork }) {
  const t = useTranslations('governanceActionWork');
  const day = useDay();
  return (
    <ActionCard title={t('sources')}>
      {data.repositories.length > 0 && (
        <ul className="gap-space-4 flex min-w-0 flex-col">
          {data.repositories.map(
            ({ name, url, link, shared, missingSince, read }) => (
              <li key={name} className="gap-space-1 flex min-w-0 flex-col">
                <span className="gap-space-2 flex flex-wrap items-center">
                  <Link href={url} external>
                    <span className="wrap-anywhere" translate="no">
                      {name}
                    </span>
                  </Link>
                  {read?.outOfDate && (
                    <Badge kind="warning">{t('outOfDate')}</Badge>
                  )}
                </span>
                <span className="type-body-small text-text-secondary">
                  {read
                    ? t('readOn', { date: day(read.at) })
                    : t('repositoryNotRead')}
                </span>
                {missingSince && (
                  <span className="type-body-small">
                    {t('missing', { date: day(missingSince) })}
                  </span>
                )}
                {link === 'suggested' && (
                  <span className="type-body-small">{t('suggested')}</span>
                )}
                {shared && (
                  <span className="type-body-small">{t('shared')}</span>
                )}
              </li>
            ),
          )}
        </ul>
      )}
      {data.progressPages.map(({ name, url }) => (
        <p key={url} className="type-body-small">
          {t.rich('progress', {
            name,
            link: (children) => (
              <Link href={url} external inline>
                {children}
              </Link>
            ),
          })}
        </p>
      ))}
    </ActionCard>
  );
}

/** The public work in the linked code. It never says which milestone it was for. */
export function WorkInCode({
  data,
  milestone,
}: {
  data: ActionWork;
  milestone: OpenMilestone | null;
}) {
  const t = useTranslations('governanceActionWork');
  const { work, repositories } = data;
  const several = repositories.filter(({ read }) => read).length > 1;
  return (
    <>
      {work ? (
        <>
          <Commits data={data} work={work} milestone={milestone} />
          <div className="gap-space-6 grid min-w-0 items-start xl:grid-cols-2">
            <Finished work={work} several={several} />
            <StillOpen data={data} work={work} />
          </div>
        </>
      ) : (
        <ActionCard title={t('code')}>
          <p className="type-body-small">
            {t(repositories.length ? 'notRead' : 'noCode')}
          </p>
        </ActionCard>
      )}
      {(repositories.length > 0 || data.progressPages.length > 0) && (
        <Sources data={data} />
      )}
    </>
  );
}
