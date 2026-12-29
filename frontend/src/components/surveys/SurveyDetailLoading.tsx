'use client';

import { useTranslations } from 'next-intl';
import { BreadcrumbRow } from '@/components/ui/BreadcrumbRow';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import { sectionTrail } from '@/lib/pageTrails';
import { Skeleton } from '@/components/ui/LoadingPlaceholder';

export function SurveyDetailLoading() {
  const t = useTranslations('surveyDetail');
  return (
    <div
      className="pt-space-6 pb-space-9 px-space-4 md:px-space-6 mx-auto max-w-6xl min-w-0"
      data-survey-detail-loading=""
      aria-busy="true"
    >
      <BreadcrumbRow>
        <Breadcrumbs items={sectionTrail(t('home'), t('survey'))} />
      </BreadcrumbRow>
      <div className="mt-space-8">
        <h1 className="type-title-xl text-text-primary">{t('survey')}</h1>
        <p className="type-body-small text-text-secondary mt-space-3">
          {t('loading')}
        </p>
        <div
          aria-hidden="true"
          className="mt-space-5 gap-x-space-7 gap-y-space-6 grid min-h-96 content-start lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start"
        >
          <Skeleton className="h-56 w-full lg:col-span-2" />
          <Skeleton className="h-36 w-full" />
          <div className="gap-space-4 grid min-w-0">
            {['close', 'roles', 'access'].map((fact) => (
              <div key={fact} className="gap-space-3 grid min-w-0">
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-5 w-full" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
