'use client';

import { useState } from 'react';
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from '@ui-sdk/react/collapsible';
import { useFormatter, useTranslations } from 'next-intl';
import { Money } from '@/components/formatting/Money';
import { cx, focusRing } from '@/components/ui/classes';
import { Link } from '@/components/ui/Link';
import { Table, type TableColumn } from '@/components/ui/Table';
import type { EntityListRow } from '@/lib/entitiesResponse';
import {
  entityDirectorySort,
  entityOrder,
  entitySortDirection,
  entityTableSorts,
  usualDirection,
  type EntityDirectoryState,
} from '@/lib/entityDirectory';
import type { AwardedTotals } from '@/lib/entityProfile';
import { entityPath } from '@/lib/entityRoutes';
import { AwardedAmounts, AwardsMissing } from './AwardedTotals';
import { useSourceName } from './bodyOfWork/useSourceName';
import { EntityStatusBadge, useEntityStatusText } from './EntityStatusBadge';
import { EntityTile } from './EntityTile';
import { entityReference } from './entityReference';
import { useEntityTranslations } from './useEntityTranslations';

const secondary = 'text-text-secondary';

function Amounts({ totals }: { totals: AwardedTotals }) {
  return (
    <>
      <AwardedAmounts totals={totals.totals} />
      {/* A source that could not be read is named once, above the table. */}
      <AwardsMissing
        missing={totals.missing?.filter((gap) => gap !== 'catalyst')}
      />
    </>
  );
}

const isGroup = (row: EntityListRow) => row.awarded.kind === 'on group page';

/** The cells the table and its phone blocks share. */
function useEntityCells() {
  const t = useTranslations('entityDirectory.table');
  const figures = useTranslations('budgetFigures');
  const reasons = useTranslations('entityDirectory.reasons');
  const work = useTranslations('entityBodyOfWork.from');
  const format = useFormatter();
  const sourceName = useSourceName();
  const words = (text: string) => <span className={secondary}>{text}</span>;
  const onGroupPage = words(t('onGroupPage'));
  const notPublished = words(figures('notPublished'));
  const notRead = words(work('notRead'));
  /** An amount is only "not published" when every source was read. */
  const noAmount = (totals?: AwardedTotals) =>
    totals?.missing?.includes('catalyst') ? notRead : notPublished;
  const unread = (row: EntityListRow) =>
    Boolean(row.unavailableSources?.length);
  const count = (value?: number) =>
    value === undefined ? notPublished : format.number(value);
  return {
    awarded: (row: EntityListRow) => {
      const { awarded, awardedTotals } = row;
      if (awarded.kind === 'on group page') return onGroupPage;
      if (awardedTotals?.totals.length)
        return <Amounts totals={awardedTotals} />;
      switch (awarded.kind) {
        // A request that was never enacted awards a true zero, unless another source is unread.
        case 'zero':
          if (awardedTotals?.missing?.includes('catalyst')) return notRead;
          return <Money lovelace={awarded.amount} tooltip={false} />;
        case 'amount':
          return <Money lovelace={awarded.amount} tooltip={false} />;
        case 'not attributable':
          return (
            <>
              {figures('notAttributable')}
              <span className={cx('type-caption block', secondary)}>
                {reasons(awarded.reason)}
              </span>
            </>
          );
        default:
          return noAmount(awardedTotals);
      }
    },
    paid: (row: EntityListRow) => {
      if (isGroup(row)) return onGroupPage;
      return row.paidTotals?.totals.length ? (
        <Amounts totals={row.paidTotals} />
      ) : (
        noAmount(row.paidTotals)
      );
    },
    sources: (row: EntityListRow, all = false) => {
      if (isGroup(row)) return onGroupPage;
      const names = row.fundingSources?.map(sourceName) ?? [];
      if (!names.length) return unread(row) ? notRead : words(t('noSource'));
      if (all || names.length === 1) return names.join(', ');
      const [first, ...others] = names;
      return (
        <span title={names.join(', ')} className="relative block">
          {first}
          <span
            aria-hidden="true"
            className={cx('type-caption block', secondary)}
          >
            {t('moreSources', { count: others.length })}
          </span>
          <span className="sr-only">, {others.join(', ')}</span>
        </span>
      );
    },
    received: (row: EntityListRow) => count(row.actionsReceivedCount),
    administered: (row: EntityListRow) => count(row.actionsAdministeredCount),
    proposals: (row: EntityListRow) => count(row.offChainProposalsCount),
    lastAward: (row: EntityListRow) => {
      if (isGroup(row)) return onGroupPage;
      if (!row.lastAwardDate) return unread(row) ? notRead : words(t('noDate'));
      return (
        <time dateTime={row.lastAwardDate}>
          {format.dateTime(new Date(row.lastAwardDate), {
            dateStyle: 'medium',
            timeZone: 'UTC',
          })}
        </time>
      );
    },
  };
}

/** A phone row: what tells entities apart, with the other figures one press away. */
function EntityBlock({
  row,
  theme,
}: {
  row: EntityListRow;
  theme: 'light' | 'dark';
}) {
  const [open, setOpen] = useState(false);
  const t = useTranslations('entityDirectory.table');
  const parts = useEntityTranslations();
  const cells = useEntityCells();
  const statusText = useEntityStatusText();
  const entity = entityReference(row, theme);
  const more = [
    ['paid', cells.paid(row)],
    ['sources', cells.sources(row, true)],
    ['received', cells.received(row)],
    ['administered', cells.administered(row)],
    ['proposals', cells.proposals(row)],
    ['lastAward', cells.lastAward(row)],
    ['profile', statusText(entity.status)],
  ] as const;
  return (
    <>
      <div className="gap-x-space-3 gap-y-space-2 flex min-w-0 flex-wrap items-start justify-between">
        <div className="gap-space-3 flex min-w-0 items-start">
          <EntityTile
            name={entity.name}
            logoUrl={entity.logoUrl}
            plate={entity.logoPlate}
            size="small"
          />
          <div className="min-w-0 wrap-anywhere">
            <Link href={entityPath(entity.slug)}>{entity.name}</Link>
            <p className={cx('type-caption', secondary)}>
              {parts(`kinds.${entity.kind}`)}
            </p>
          </div>
        </div>
        <dl className="type-body-small ms-auto min-w-0 text-end">
          <dt className={cx('type-caption', secondary)}>
            {parts('card.awarded')}
          </dt>
          <dd>{cells.awarded(row)}</dd>
        </dl>
      </div>
      <Collapsible open={open} onOpenChange={(next) => setOpen(next)}>
        <CollapsibleTrigger
          aria-label={t(open ? 'fewerFiguresOf' : 'moreFiguresOf', {
            name: entity.name,
          })}
          className={cx(
            'type-label text-action-primary rounded-small min-h-11 cursor-pointer text-start underline underline-offset-4',
            focusRing,
          )}
        >
          {t(open ? 'fewerFigures' : 'moreFigures')}
        </CollapsibleTrigger>
        <CollapsiblePanel>
          <dl className="gap-x-space-4 gap-y-space-2 border-border-subtle pt-space-3 grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] border-t">
            {more.map(([key, value]) => (
              <div key={key} className="contents">
                <dt className={cx('type-body-small', secondary)}>
                  {t(`columns.${key}`)}
                </dt>
                <dd className="type-body-small min-w-0 wrap-anywhere">
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        </CollapsiblePanel>
      </Collapsible>
    </>
  );
}

export function EntityTable({
  rows,
  state,
  theme,
  onChange,
}: {
  rows: EntityListRow[];
  state: EntityDirectoryState;
  theme: 'light' | 'dark';
  onChange: (changes: Partial<EntityDirectoryState>) => void;
}) {
  const t = useTranslations('entityDirectory');
  const parts = useEntityTranslations();
  const cells = useEntityCells();
  const sort = entityDirectorySort(state);
  const dir = entitySortDirection(state);
  const number = { align: 'end', sortable: true } as const;
  const columns: TableColumn<EntityListRow>[] = [
    {
      key: 'name',
      header: t('table.columns.name'),
      sortable: true,
      className: 'min-w-44 max-w-64',
      cell: (row) => {
        const entity = entityReference(row, theme);
        return (
          <span className="gap-space-2 flex min-w-0 items-center">
            <EntityTile
              name={entity.name}
              logoUrl={entity.logoUrl}
              plate={entity.logoPlate}
              size="small"
            />
            <span className="min-w-0 wrap-anywhere">
              <Link href={entityPath(entity.slug)}>{entity.name}</Link>
            </span>
          </span>
        );
      },
    },
    {
      key: 'kind',
      header: t('table.columns.kind'),
      cell: (row) => parts(`kinds.${row.kind}`),
    },
    {
      ...number,
      key: 'awarded',
      header: parts('card.awarded'),
      cell: cells.awarded,
    },
    {
      ...number,
      key: 'paid',
      header: t('table.columns.paid'),
      cell: cells.paid,
    },
    {
      key: 'sources',
      header: t('table.columns.sources'),
      cell: (row) => <div className="min-w-28">{cells.sources(row)}</div>,
    },
    {
      ...number,
      key: 'received',
      header: t('table.columns.received'),
      cell: cells.received,
    },
    {
      ...number,
      key: 'administered',
      header: t('table.columns.administered'),
      cell: cells.administered,
    },
    {
      ...number,
      key: 'proposals',
      header: t('table.columns.proposals'),
      cell: cells.proposals,
    },
    {
      ...number,
      key: 'last-award',
      header: t('table.columns.lastAward'),
      className: 'whitespace-nowrap',
      cell: cells.lastAward,
    },
    {
      key: 'profile',
      header: t('table.columns.profile'),
      cell: (row) => (
        // The badge may break inside a word, so it needs a width to keep.
        <div className="min-w-28">
          <EntityStatusBadge status={entityReference(row, theme).status} />
        </div>
      ),
    },
  ];
  return (
    <Table
      caption={t('results')}
      columns={columns}
      rows={rows}
      getRowKey={(row) => row.slug}
      density="dense"
      sort={{
        key: sort,
        direction: dir === 'asc' ? 'ascending' : 'descending',
      }}
      onSortChange={(key) => {
        const next = entityTableSorts.find((value) => value === key);
        if (!next) return;
        const opposite = dir === 'asc' ? 'desc' : 'asc';
        onChange(
          entityOrder(next, next === sort ? opposite : usualDirection(next)),
        );
      }}
      renderCard={(row) => <EntityBlock row={row} theme={theme} />}
    />
  );
}
