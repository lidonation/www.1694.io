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
      className="pt-space-6 pb-space-9 mx-auto max-w-6xl min-w-0 px-4 md:px-8"
      data-survey-detail-loading=""
      aria-busy="true"
    >
      <BreadcrumbRow>
        <Breadcrumbs items={sectionTrail(t('home'), t('survey'))} />
      </BreadcrumbRow>
      <div className="mt-space-8">
        <h1 className="type-title-xl text-text-primary">{t('survey')}</h1>
        <p className="type-body-small text-text-secondary mt-3">
          {t('loading')}
        </p>
        <div
          aria-hidden="true"
          className="mt-6 grid min-h-96 content-start gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start"
        >
          <Skeleton className="h-56 w-full lg:col-span-2" />
          <Skeleton className="h-36 w-full" />
          <div className="grid min-w-0 gap-4">
            {['close', 'roles', 'access'].map((fact) => (
              <div key={fact} className="grid min-w-0 gap-3">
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
