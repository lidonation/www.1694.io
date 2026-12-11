'use client';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/Badge';
import { Link } from '@/components/ui/Link';
import { StatePanel } from '@/components/ui/StatePanel';
import { LoadingPlaceholder } from '@/components/ui/LoadingPlaceholder';
import { headerDestinations } from '@/components/layout/header.types';
import {
  listPendingTies,
  tieActionTitle,
} from '@/services/requests/actionTies';
export function EntityPendingTies({
  slug,
  cacheScope,
}: {
  slug: string;
  cacheScope: string;
}) {
  const t = useTranslations('entityTies');
  const query = useQuery({
    queryKey: ['entity-pending-ties', slug, cacheScope],
    queryFn: ({ signal }) => listPendingTies(slug, signal),
    gcTime: 0,
    staleTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
  if (query.isPending)
    return (
      <LoadingPlaceholder label={t('loading')}>
        <span />
      </LoadingPlaceholder>
    );
  if (query.isError)
    return (
      <StatePanel
        headingLevel={3}
        title={t('loadFailed')}
        actions={[
          { children: t('retry'), onClick: () => void query.refetch() },
        ]}
      >
        {t('failedBody')}
      </StatePanel>
    );
  if (!query.data?.length) return null;
  return (
    <section className="gap-space-3 flex min-w-0 flex-col">
      <h3 className="type-title-sm">{t('pendingTitle')}</h3>
      <ul className="gap-space-3 flex min-w-0 flex-col">
        {query.data.map((item) => (
          <li
            key={item.id}
            className="border-border-subtle rounded-medium p-space-4 gap-space-2 flex min-w-0 flex-col items-start border"
          >
            <Badge kind="neutral">{t('waiting')}</Badge>
            <Link href={`${headerDestinations.onChain}/${item.action.id}`}>
              <span translate="no" lang="und">
                {tieActionTitle(item.action)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
