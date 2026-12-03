'use client';

import {
  LoadingPlaceholder,
  Skeleton,
} from '@/components/ui/LoadingPlaceholder';
import { useActionPageStatesCopy } from './useActionPageStatesCopy';

export function ActionPageLoading() {
  const { t, lang } = useActionPageStatesCopy();
  return (
    <div lang={lang} className="pt-space-6 pb-space-9" data-action-page-loading>
      <LoadingPlaceholder label={t('loading')}>
        <Skeleton className="h-12 w-3/4" />
        <div className="gap-space-6 grid lg:grid-cols-[minmax(0,1fr)_360px] 2xl:grid-cols-[minmax(0,1fr)_400px]">
          <div className="gap-space-6 flex flex-col">
            <Skeleton className="h-40 w-full" />
            <Skeleton className="h-64 w-full" />
          </div>
          <Skeleton className="h-64 w-full" />
        </div>
      </LoadingPlaceholder>
    </div>
  );
}
