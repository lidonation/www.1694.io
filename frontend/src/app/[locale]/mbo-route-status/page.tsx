import type { Metadata } from 'next';
import { MboDetailFailure } from '@/components/mbos/MboDetailRecovery';
import { isMboSlug } from '@/lib/mboRoutes';
import { SiteNotFound } from '../not-found';

export const metadata: Metadata = { robots: { index: false, follow: true } };

/** The loopback page behind the group family's 404 and 503 (mboRouteResponse). */
export default async function MboRouteStatus({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { status, path, group } = await searchParams;
  if (status === '503' && typeof group === 'string' && isMboSlug(group))
    return <MboDetailFailure slug={group} />;
  return (
    <SiteNotFound pathname={typeof path === 'string' ? path : ''} directory />
  );
}
