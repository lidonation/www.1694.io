import {
  dehydrate,
  HydrationBoundary,
  QueryClient,
} from '@tanstack/react-query';
import { getPublicHomeActivity } from '@/services/requests/getPublicHomeActivity';
import { homeActivityQueryKey } from '../../../types/activity';
import type { Metadata } from 'next';
import { LegacyCipRedirect } from '@/components/1694.io/LegacyCipRedirect';
import { HomeOpening } from '@/components/home/HomeOpening';
import { HomePanels } from '@/components/home/HomePanels';
import { editorialMetadata } from '@/lib/editorialMetadata';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return editorialMetadata(locale, 'home');
}

export default async function Page() {
  const client = new QueryClient();
  const page = await getPublicHomeActivity();
  if (page) client.setQueryData(homeActivityQueryKey, page);
  return (
    <div className="py-space-8">
      <LegacyCipRedirect />
      <HomeOpening />
      <HydrationBoundary state={dehydrate(client)}>
        <HomePanels />
      </HydrationBoundary>
    </div>
  );
}
