'use client';

import { useTranslations } from 'next-intl';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import type { EntityProfile } from '@/lib/entityProfile';
import { entityTrail } from '@/lib/pageTrails';
import { EntityBodyOfWorkContent } from './EntityBodyOfWorkContent';
import { EntityProfileHeader } from './EntityProfile';

export function EntityBodyOfWork({ profile }: { profile: EntityProfile }) {
  const t = useTranslations('entityProfile');
  const name = profile.identity.name.value;
  return (
    <article className="base_container text-text-primary py-space-6 gap-space-6 flex min-w-0 flex-col wrap-anywhere">
      <Breadcrumbs items={entityTrail(t, name)} />
      <EntityProfileHeader profile={profile} />
      <EntityBodyOfWorkContent
        key={profile.slug}
        slug={profile.slug}
        name={name}
      />
    </article>
  );
}
