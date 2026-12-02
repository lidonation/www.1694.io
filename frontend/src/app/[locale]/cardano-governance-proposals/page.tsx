import type { Locale } from '@/constants/locales';
import { proposalListMetadata } from '@/lib/proposalMetadata';
import ProposalsPage from './content';

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ locale: Locale }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return proposalListMetadata((await params).locale, await searchParams);
}

export default function Page() {
  return <ProposalsPage />;
}
