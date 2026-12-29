'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { BreadcrumbRow } from '@/components/ui/BreadcrumbRow';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import { StatePanel } from '@/components/ui/StatePanel';
import { sectionTrail } from '@/lib/pageTrails';

/** The width and breadcrumb every state of the survey page shares. */
export function SurveyFrame({ children }: { children: ReactNode }) {
  const t = useTranslations('surveyDetail');
  return (
    <div className="pt-space-6 pb-space-9 px-space-4 md:px-space-6 mx-auto max-w-6xl min-w-0 has-data-survey-editing:max-w-5xl">
      <BreadcrumbRow>
        <Breadcrumbs items={sectionTrail(t('home'), t('survey'))} />
      </BreadcrumbRow>
      {children}
    </div>
  );
}

/** Apart from `SurveyPage`, so the 404 page does not load the answer form. */
export function SurveyFailure({ kind }: { kind: 'not-found' | 'unavailable' }) {
  const t = useTranslations('surveyDetail');
  const router = useRouter();
  const missing = kind === 'not-found';
  return (
    <SurveyFrame>
      <div className="mt-space-8">
        <StatePanel
          headingLevel={1}
          variant="page"
          title={t(missing ? 'notFound' : 'unavailable')}
          actions={
            missing
              ? []
              : [{ children: t('retry'), onClick: () => router.refresh() }]
          }
        >
          {t(missing ? 'notFoundBody' : 'unavailableBody')}
        </StatePanel>
      </div>
    </SurveyFrame>
  );
}
