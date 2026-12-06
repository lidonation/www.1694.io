'use client';

import { useTranslations } from 'next-intl';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import { Skeleton } from '@/components/ui/LoadingPlaceholder';
import { StatePanel } from '@/components/ui/StatePanel';
import { mboPageFrame } from '@/lib/mboRoutes';

export const mboDetailFrame =
  'gap-space-6 py-space-6 text-text-primary flex min-w-0 flex-col';
export const mboDetailGrid =
  'gap-space-6 grid min-w-0 items-start min-[1024px]:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]';

function RecoveryBreadcrumbs({ slug, name }: { slug: string; name: string }) {
  const shell = useTranslations('shell');
  return (
    <Breadcrumbs
      items={
        mboPageFrame(
          { slug, name },
          { home: shell('home'), title: shell('mbos') },
        ).breadcrumbs
      }
    />
  );
}

export function MboDetailLoading({ slug }: { slug: string }) {
  const t = useTranslations('mboDetail');
  return (
    <div className={mboDetailFrame} data-mbo-recovery="loading">
      <RecoveryBreadcrumbs slug={slug} name={slug} />
      <div className={mboDetailGrid}>
        <div className="gap-space-6 flex min-w-0 flex-col" role="status">
          <h1 className="type-title-xl">
            <span className="sr-only">{t('loadingGroup')}</span>
            <span
              aria-hidden="true"
              className="bg-border-subtle block h-[1lh] w-72 max-w-full rounded"
            />
          </h1>
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-36 w-full" />
        </div>
        <Skeleton className="h-52 w-full" />
      </div>
    </div>
  );
}

export function MboDetailFailure({
  slug,
  name = slug,
}: {
  slug: string;
  name?: string;
}) {
  const t = useTranslations('mboDetail');
  const routes = useTranslations('mboRoutes');
  return (
    <div className={mboDetailFrame} data-mbo-recovery="failed">
      <RecoveryBreadcrumbs slug={slug} name={name} />
      <StatePanel
        headingLevel={1}
        title={t('groupLoadFailed')}
        actions={[
          {
            children: routes('retry'),
            onClick: () => window.location.reload(),
          },
        ]}
      >
        <p>{t('groupLoadFailedBody')}</p>
      </StatePanel>
    </div>
  );
}
