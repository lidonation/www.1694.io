'use client';
import { useTranslations } from 'next-intl';
import type { EntityProfileResult } from '@/lib/entityProfile';
import { claimDomain } from '@/lib/entityClaim';
import { entityPath, entityDirectoryPath } from '@/lib/entityRoutes';
import { useEntityFormRetry } from '@/hooks/useEntityFormRetry';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import { EntityProfile } from './EntityProfile';
import { EntityClaim } from './EntityClaim';
export function EntityClaimClient({
  slug,
  seed,
}: {
  slug: string;
  seed: Exclude<EntityProfileResult, { status: 'moved' }>;
}) {
  const { result, loading, retry } = useEntityFormRetry(slug, seed, 'claim');
  const t = useTranslations('entityClaim');
  const common = useTranslations('entityProfile');
  if (result.status !== 'found')
    return (
      <EntityProfile
        slug={slug}
        result={result}
        loading={loading}
        onRetry={retry}
      />
    );
  const profile = result.value;
  const name = profile.identity.name.value;
  return (
    <div className="base_container text-text-primary py-space-6 gap-space-6 flex min-w-0 flex-col wrap-anywhere">
      <Breadcrumbs
        items={[
          { label: common('home'), href: '/' },
          { label: common('directory'), href: entityDirectoryPath },
          { label: name, href: entityPath(profile.slug) },
          { label: t('title') },
        ]}
      />
      <header className="gap-space-3 flex max-w-2xl flex-col">
        <h1 className="type-title-xl">{t('title')}</h1>
        <p className="type-body">{t('intro')}</p>
        <p translate="no" className="type-title-sm">
          {name}
        </p>
      </header>
      <EntityClaim
        slug={profile.slug}
        name={name}
        domain={claimDomain(
          profile.identity.links.find((link) => link.kind === 'website')?.value,
        )}
        claimed={profile.identity.status.value !== 'unclaimed'}
      />
    </div>
  );
}
