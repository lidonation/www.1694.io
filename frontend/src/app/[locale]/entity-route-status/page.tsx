import type { Metadata } from 'next';
import { SiteNotFound } from '../not-found';

export const metadata: Metadata = { robots: { index: false, follow: true } };

export default async function EntityRouteStatus({
  searchParams,
}: {
  searchParams: Promise<{ path?: string }>;
}) {
  return <SiteNotFound pathname={(await searchParams).path ?? ''} />;
}
