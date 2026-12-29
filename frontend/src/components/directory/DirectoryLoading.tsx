'use client';
import { useTranslations } from 'next-intl';
import { directoryPageSize } from '@/lib/directory';
import { Skeleton } from '@/components/ui/LoadingPlaceholder';

const rows = Array.from({ length: directoryPageSize }, (_, index) => index);

export function DirectoryLoading({ page = 1 }: { page?: number }) {
  const t = useTranslations('directory.list');
  return (
    <div>
      <p role="status" className="sr-only">
        {page > 1 ? t('loadingPage', { page }) : t('loading')}
      </p>
      <div aria-busy="true" aria-hidden="true">
        <div className="mb-space-4 flex h-6 items-center">
          <Skeleton className="h-4 w-32" />
        </div>
        <div className="mb-space-4 gap-space-2 flex h-6 items-center">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-4 w-40" />
        </div>
        <div className="rounded-medium border-border-subtle bg-surface-raised hidden overflow-hidden border md:block">
          <div className="bg-surface-sunken gap-space-4 px-space-3 flex h-10 items-center justify-between">
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-3 w-16" />
          </div>
          {rows.map((index) => (
            <div
              key={index}
              data-directory-loader-row="table"
              className="border-border-subtle gap-space-3 px-space-3 flex h-[92px] items-center border-t lg:h-[68px]"
            >
              <Skeleton className="rounded-pill size-10 shrink-0" />
              <div className="gap-space-2 flex min-w-0 flex-1 flex-col">
                <Skeleton className="h-4 w-2/5" />
                <Skeleton className="h-3 w-1/4" />
                <Skeleton className="h-4 w-12 lg:hidden" />
              </div>
              <Skeleton className="h-4 w-14" />
              <Skeleton className="hidden h-4 w-16 lg:block" />
              <Skeleton className="h-4 w-14" />
            </div>
          ))}
        </div>
        <div className="gap-space-3 flex flex-col md:hidden">
          {rows.map((index) => (
            <div
              key={index}
              data-directory-loader-row="card"
              className="rounded-medium border-border-subtle bg-surface-raised p-space-4 border"
            >
              <div className="gap-space-3 flex items-start">
                <Skeleton className="rounded-pill size-10 shrink-0" />
                <div className="grid min-w-0 flex-1 grid-rows-[1.5rem_1rem_1.5rem] items-center">
                  <Skeleton className="h-4 w-2/3" />
                  <Skeleton className="h-3 w-1/2" />
                  <Skeleton className="h-4 w-12" />
                </div>
              </div>
              <div className="mt-space-4 gap-space-2 grid">
                {[0, 1, 2, 3].map((figure) => (
                  <div
                    key={figure}
                    className="flex h-5 items-center justify-between"
                  >
                    <Skeleton className="h-3 w-20" />
                    <Skeleton className="h-3 w-14" />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
