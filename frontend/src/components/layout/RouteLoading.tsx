'use client';

import { HomeLoading } from '@/components/home/HomeLoading';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
  LoadingPlaceholder,
  Skeleton,
} from '@/components/ui/LoadingPlaceholder';

export function RouteLoading() {
  const pathname = usePathname();
  const t = useTranslations('system');
  const section = pathname?.split('/')[2];
  const labels: Record<string, string> = {
    dreps: t('loadingDReps'),
    voters: t('loadingVoter'),
  };
  const label = labels[section ?? ''] ?? t('loadingPage');
  if (/^\/[^/]+\/?$/.test(pathname ?? '')) return <HomeLoading label={label} />;
  return (
    <div className="py-space-6" data-system-page="loading">
      <h1 className="sr-only">{label}</h1>
      <div className="mb-space-5">
        <Skeleton className="h-5 w-40 max-w-full" />
      </div>
      <LoadingPlaceholder label={label}>
        <Skeleton className="h-11 w-80 max-w-full" />
        <div className="gap-space-5 tablet:grid-cols-2 desktop:grid-cols-3 grid grid-cols-1">
          {[0, 1, 2].map((card) => (
            <div
              key={card}
              data-loading-card=""
              className="border-border-subtle bg-surface-raised gap-space-4 rounded-large p-space-5 flex min-w-0 flex-col border"
            >
              <Skeleton className="rounded-pill h-10 w-10" />
              <Skeleton className="h-5 w-2/3" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-4/5" />
            </div>
          ))}
        </div>
      </LoadingPlaceholder>
    </div>
  );
}
