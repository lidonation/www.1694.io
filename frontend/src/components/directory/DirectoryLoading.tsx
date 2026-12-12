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
        <div className="mb-space-4 flex h-6 items-center gap-2">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-4 w-40" />
        </div>
        <div className="rounded-medium border-border-subtle bg-surface-raised hidden overflow-hidden border md:block">
          <div className="bg-surface-sunken flex h-10 items-center justify-between gap-4 px-3">
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-3 w-16" />
          </div>
          {rows.map((index) => (
            <div
              key={index}
              data-directory-loader-row="table"
              className="border-border-subtle flex h-[92px] items-center gap-3 border-t px-3 lg:h-[68px]"
            >
              <Skeleton className="size-10 shrink-0 rounded-full" />
              <div className="flex min-w-0 flex-1 flex-col gap-2">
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
        <div className="flex flex-col gap-3 md:hidden">
          {rows.map((index) => (
            <div
              key={index}
              data-directory-loader-row="card"
              className="rounded-medium border-border-subtle bg-surface-raised border p-4"
            >
              <div className="flex items-start gap-3">
                <Skeleton className="size-10 shrink-0 rounded-full" />
                <div className="grid min-w-0 flex-1 grid-rows-[1.5rem_1rem_1.5rem] items-center">
                  <Skeleton className="h-4 w-2/3" />
                  <Skeleton className="h-3 w-1/2" />
                  <Skeleton className="h-4 w-12" />
                </div>
              </div>
              <div className="mt-4 grid gap-2">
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
