'use client';

import { useTranslations } from 'next-intl';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import type { EntityProfile } from '@/lib/entityProfile';
import { entityDirectoryPath } from '@/lib/entityRoutes';
import { EntityProfileHeader } from './EntityProfile';
import { EntityRecordContent } from './EntityRecordContent';

export function EntityRecord({ profile }: { profile: EntityProfile }) {
  const t = useTranslations('entityProfile');
  return (
    <article className="base_container text-text-primary py-space-6 gap-space-6 flex min-w-0 flex-col wrap-anywhere">
      <Breadcrumbs
        items={[
          { label: t('home'), href: '/' },
          { label: t('directory'), href: entityDirectoryPath },
          { label: profile.identity.name.value },
        ]}
      />
      <EntityProfileHeader profile={profile} />
      <EntityRecordContent key={profile.slug} slug={profile.slug} />
    </article>
  );
}
