'use client';

import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import { Suspense } from 'react';
import { useTranslations } from 'next-intl';
import { StatePanel } from '@/components/ui/StatePanel';
import { headerDestinations as routes } from '@/components/layout/header.types';

import { mboDirectoryPath } from '@/lib/mboRoutes';

// Every page loads this file in case it has to show it, so the search and its
// data requests stay out until a page really is missing.
const NotFoundGoals = dynamic(() =>
  import('@/components/system/NotFoundGoals').then(
    (module) => module.NotFoundGoals,
  ),
);
const NotFoundSearch = dynamic(() =>
  import('@/components/system/NotFoundGoals').then(
    (module) => module.NotFoundSearch,
  ),
);

export function SiteNotFound({
  pathname,
  directory = false,
}: {
  pathname: string;
  directory?: boolean;
}) {
  const t = useTranslations('system');
  const groups = useTranslations('mboRoutes');
  return (
    <div className="py-space-9" data-system-page="not-found">
      <div className="max-w-[40rem]">
        <p className="type-label text-text-secondary mb-space-3">
          {t('error404')}
        </p>
        <StatePanel
          variant="page"
          headingLevel={1}
          title={t('notFound')}
          actions={[
            directory
              ? { href: mboDirectoryPath, children: groups('allGroups') }
              : { href: routes.dreps, children: t('browseDReps') },
            { href: routes.home, variant: 'secondary', children: t('goHome') },
          ]}
        >
          <p>{t('addressMissing')}</p>
          <p className="type-mono mt-space-2 wrap-anywhere">{pathname}</p>
        </StatePanel>
        {directory ? null : (
          <Suspense fallback={null}>
            <NotFoundSearch />
          </Suspense>
        )}
      </div>
      {directory ? null : (
        <Suspense fallback={null}>
          <NotFoundGoals />
        </Suspense>
      )}
    </div>
  );
}

export default function NotFound() {
  return <SiteNotFound pathname={usePathname()} />;
}
