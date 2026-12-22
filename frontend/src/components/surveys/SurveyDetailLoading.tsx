'use client';

import { useTranslations } from 'next-intl';
import { BreadcrumbRow } from '@/components/ui/BreadcrumbRow';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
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
        <Breadcrumbs
          items={[{ label: t('home'), href: '/' }, { label: t('survey') }]}
        />
      </BreadcrumbRow>
      <div className="mt-space-8">
        <h1 className="type-title-xl text-text-primary">{t('survey')}</h1>
        <p className="type-body-small text-text-secondary mt-3">
          {t('loading')}
        </p>
        <div
          aria-hidden="true"
          className="mt-5 grid min-h-96 content-start gap-6"
        >
          <div className="border-border-subtle bg-surface-raised rounded-medium grid grid-cols-2 gap-4 border p-4 md:grid-cols-3 md:p-6">
            {['access', 'roles', 'close', 'answers', 'owner', 'reference'].map(
              (fact) => (
                <div key={fact} className="grid min-w-0 gap-3">
                  <Skeleton className="h-4 w-2/3" />
                  <Skeleton className="h-5 w-full" />
                </div>
              ),
            )}
          </div>
          <Skeleton className="h-10 w-2/3" />
          <Skeleton className="h-36 w-full" />
        </div>
      </div>
    </div>
  );
}
