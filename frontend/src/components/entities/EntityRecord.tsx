'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import { RouteNavigation } from '@/components/ui/RouteNavigation';
import { Alert } from '@/components/ui/Alert';
import type { EntityProfile } from '@/lib/entityProfile';
import { entityDirectoryPath, entityPath } from '@/lib/entityRoutes';
import { EntityProfileHead } from './EntityProfile';
import { EntityRecordContent } from './EntityRecordContent';
import { useEntityDate } from './useEntityDate';

export function EntityRecord({ profile }: { profile: EntityProfile }) {
  const t = useTranslations('entityProfile');
  const locale = useLocale();
  const date = useEntityDate();
  const base = `/${locale}${entityPath(profile.slug)}`;
  return (
    <article className="base_container text-text-primary py-space-6 gap-space-6 flex min-w-0 flex-col wrap-anywhere">
      <Breadcrumbs
        items={[
          { label: t('home'), href: '/' },
          { label: t('directory'), href: entityDirectoryPath },
          { label: profile.identity.name.value },
        ]}
      />
      <EntityProfileHead profile={profile} />
      {profile.stale && (
        <Alert kind="warning" title={t('stale.title')}>
          {t('stale.body', { date: date(profile.readAt) })}
        </Alert>
      )}
      <RouteNavigation
        label={t('tabs.label')}
        items={[
          { label: t('tabs.profile'), href: base },
          { label: t('tabs.record'), href: `${base}/record` },
        ]}
      />
      <EntityRecordContent key={profile.slug} slug={profile.slug} />
    </article>
  );
}
