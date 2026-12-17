'use client';

import { useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import {
  LoadingPlaceholder,
  Skeleton,
} from '@/components/ui/LoadingPlaceholder';
import { StatePanel } from '@/components/ui/StatePanel';
import { Table, type TableColumn } from '@/components/ui/Table';
import { Pagination } from '@/components/ui/Pagination';
import {
  entityRecordChanges,
  entityRecordPageSize,
  type EntityRecordEntry,
} from '@/lib/entityRecord';
import { instant } from '@/lib/valueFormatters';
import { getEntityRecord } from '@/services/requests/getEntityRecord';
import { useEntityDate } from './useEntityDate';

const authorKeys = {
  'The entity': 'entity',
  'Lido Nation': 'lido',
  'Public record': 'record',
} as const;

const untranslated = (value: ReactNode) => (
  <bdi translate="no" lang="und" className="whitespace-pre-wrap">
    {value}
  </bdi>
);

export function EntityRecordContent({ slug }: { slug: string }) {
  const t = useTranslations('entityRecord');
  const date = useEntityDate();
  const [page, setPage] = useState(1);
  // The last page count read, kept outside the query cache so a failed page
  // still offers navigation after earlier pages have been evicted.
  const [knownPages, setKnownPages] = useState(1);
  const query = useQuery({
    queryKey: ['entity-record', slug, page],
    queryFn: async () => {
      const result = await getEntityRecord(slug, page);
      setKnownPages(result.totalPages);
      return result;
    },
    retry: false,
    refetchOnWindowFocus: false,
    staleTime: 60_000,
  });
  const columns: TableColumn<EntityRecordEntry>[] = [
    {
      key: 'when',
      header: t('when'),
      width: '24%',
      cell: (row) => (
        <time dateTime={instant(row.recordedAt)?.toISOString()}>
          {date(row.recordedAt)}
        </time>
      ),
    },
    {
      key: 'change',
      header: t('what'),
      cell: (row) => (
        <div className="gap-space-1 flex min-w-0 flex-col wrap-anywhere">
          <p>
            {'key' in row
              ? t.rich(`templates.${row.key}`, {
                  ...row.params,
                  ...('old' in row.params && {
                    old: row.params.old ?? '',
                    oldKind: row.params.old === null ? 'missing' : 'present',
                  }),
                  value: untranslated,
                })
              : t(`changes.${entityRecordChanges[row.change]}`)}
          </p>
          {'reason' in row && row.reason !== undefined && (
            <p
              className="text-text-secondary whitespace-pre-wrap"
              translate="no"
              lang="und"
            >
              {row.reason}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'by',
      header: t('by'),
      width: '22%',
      cell: (row) => t(`authors.${authorKeys[row.author]}`),
    },
  ];
  const record = query.data;
  const pageCount = Math.max(1, record?.totalPages ?? knownPages);
  const onlyFirstEntry =
    record &&
    (record.totalItems === 0 ||
      (record.totalItems === 1 &&
        record.data[0] &&
        'change' in record.data[0] &&
        record.data[0].change === 'Built from the public record'));
  let state = 'loaded';
  if (query.isPending) state = 'loading';
  else if (query.isError) state = 'failed';
  return (
    <section
      aria-label={t('title')}
      className="gap-space-5 flex min-w-0 flex-col"
      data-entity-record-state={state}
    >
      <h2 className="sr-only">{t('title')}</h2>
      <p className="type-body">{t('lead')}</p>
      {query.isPending && (
        <LoadingPlaceholder label={t('loading')}>
          <Skeleton className="h-40" />
        </LoadingPlaceholder>
      )}
      {query.isError && (
        <StatePanel
          title={t('failed.title')}
          headingLevel={3}
          actions={[
            {
              variant: 'secondary',
              children: t('failed.retry'),
              onClick: () => query.refetch(),
            },
          ]}
        >
          {t('failed.body')}
        </StatePanel>
      )}
      {!query.isError && record && (
        <>
          {onlyFirstEntry && (
            <StatePanel title={t('empty.title')} headingLevel={3}>
              {record.data[0]
                ? t('empty.body', { date: date(record.data[0].recordedAt) })
                : t('empty.noEntries')}
            </StatePanel>
          )}
          {record.data.length > 0 && !onlyFirstEntry && (
            <Table
              caption={t('title')}
              // The enclosing record section is already this landmark.
              scrollRegion={false}
              columns={columns}
              rows={record.data}
              getRowKey={(row) => row.id}
              renderCard={(row) => (
                <dl className="gap-space-3 flex min-w-0 flex-col">
                  {columns.map((column) => (
                    <div
                      key={column.key}
                      className="gap-space-1 flex min-w-0 flex-col"
                    >
                      <dt className="type-caption-strong text-text-secondary">
                        {column.header}
                      </dt>
                      <dd className="type-body-small min-w-0 wrap-anywhere">
                        {column.cell(row)}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
            />
          )}
        </>
      )}
      {pageCount > 1 && (
        <Pagination
          label={t('pagination')}
          page={page}
          pageCount={pageCount}
          pageSize={entityRecordPageSize}
          onPageChange={setPage}
          compactOnMobile
        />
      )}
    </section>
  );
}
