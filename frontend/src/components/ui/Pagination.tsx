'use client';

import {
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationList,
  PaginationNext,
  PaginationPrevious,
  Pagination as UiPagination,
} from '@ui-sdk/react/pagination';
import { useTranslations } from 'next-intl';
import { cx, focusRing } from './classes';
import type { PaginationProps } from './navigation.types';

export type { PaginationProps } from './navigation.types';

const target = cx(
  'type-label rounded-medium inline-flex h-10 min-w-10 cursor-pointer items-center justify-center px-space-3 no-underline',
  'border-border-control bg-surface-raised text-text-primary border',
  'ui-hover:bg-surface-sunken',
  'data-current:border-action-primary data-current:bg-action-primary data-current:text-action-on-primary',
  'data-disabled:border-border-subtle data-disabled:text-text-secondary data-disabled:cursor-not-allowed data-disabled:bg-surface-raised',
  focusRing,
);

export function Pagination({
  label,
  page,
  defaultPage = 1,
  pageCount,
  pageSize,
  onPageChange,
  getHref,
  disabled,
  sequential = false,
  busy,
  compactOnMobile = false,
}: PaginationProps) {
  const t = useTranslations('ui');
  return (
    <UiPagination
      className="gap-x-space-5 gap-y-space-3 flex flex-wrap items-center"
      aria-label={label ?? t('pagination')}
      aria-busy={busy || undefined}
      page={page}
      defaultPage={page === undefined ? defaultPage : undefined}
      pageCount={pageCount}
      siblings={1}
      boundaries={1}
      getHref={getHref}
      disabled={disabled}
      onPageChange={(next, details) => {
        if (getHref && onPageChange && page !== undefined) details.cancel();
        onPageChange?.(next);
      }}
    >
      {({ page: current, pageCount: count, items }) => (
        <>
          <PaginationList className="gap-space-2 flex flex-wrap items-center">
            <PaginationItem>
              <PaginationPrevious className={target}>
                {t('previous')}
              </PaginationPrevious>
            </PaginationItem>
            {!sequential &&
              items.map((item) => (
                <PaginationItem
                  key={item}
                  className={compactOnMobile ? 'hidden md:block' : undefined}
                >
                  {typeof item === 'number' ? (
                    <PaginationLink page={item} className={target} />
                  ) : (
                    <PaginationEllipsis className="type-label text-text-primary inline-flex h-10 w-11 items-center justify-center" />
                  )}
                </PaginationItem>
              ))}
            {sequential && (
              <PaginationItem className="type-body-small text-text-secondary">
                <span role="status">{t('currentPage', { page: current })}</span>
              </PaginationItem>
            )}
            {!sequential && compactOnMobile && (
              <PaginationItem className="type-body-small text-text-secondary md:hidden">
                {t('pagePosition', { page: current, pageCount: count })}
              </PaginationItem>
            )}
            <PaginationItem>
              <PaginationNext className={target}>{t('next')}</PaginationNext>
            </PaginationItem>
          </PaginationList>
          {!sequential && (
            <p
              className={cx(
                'type-body-small text-text-secondary',
                compactOnMobile && 'hidden md:block',
              )}
            >
              {t('pageSummary', { page: current, pageCount: count, pageSize })}
            </p>
          )}
        </>
      )}
    </UiPagination>
  );
}
