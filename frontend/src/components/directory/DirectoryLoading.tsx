'use client';
import { useTranslations } from 'next-intl';
import { directoryPageSize } from '@/lib/directory';
import {
  LoadingPlaceholder,
  Skeleton,
} from '@/components/ui/LoadingPlaceholder';

export function DirectoryLoading({ page = 1 }: { page?: number }) {
  const t = useTranslations('directory.list');
  return (
    <div aria-busy="true">
      <LoadingPlaceholder
        label={page > 1 ? t('loadingPage', { page }) : t('loading')}
      >
        {Array.from({ length: directoryPageSize }, (_, index) => (
          <div
            key={index}
            className="border-border-subtle flex items-start gap-3 border-b py-4 md:items-center"
          >
            <Skeleton className="size-10 shrink-0 rounded-full" />
            <div className="flex min-w-0 flex-1 flex-col gap-3">
              <Skeleton className="h-5 w-2/3" />
              <Skeleton className="h-4 w-1/2" />
              <div className="grid grid-cols-2 gap-3 md:hidden">
                <Skeleton className="h-4" />
                <Skeleton className="h-4" />
              </div>
            </div>
            <Skeleton className="hidden h-5 w-20 md:block" />
            <Skeleton className="hidden h-5 w-20 md:block" />
          </div>
        ))}
      </LoadingPlaceholder>
    </div>
  );
}
