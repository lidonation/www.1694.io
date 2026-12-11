'use client';

import { useTranslations } from 'next-intl';
import {
  LoadingPlaceholder,
  Skeleton,
} from '@/components/ui/LoadingPlaceholder';

// Shown inside the profile frame, which already holds the page's h1.
export function ProfileSectionLoading() {
  const t = useTranslations('system');
  return (
    <div className="py-space-5" data-profile-section="loading">
      <LoadingPlaceholder label={t('loadingPage')}>
        <Skeleton className="h-5 w-2/3" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-4/5" />
      </LoadingPlaceholder>
    </div>
  );
}
