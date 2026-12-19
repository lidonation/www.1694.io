import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { VoterHandleStatus } from '@/components/voters/VoterHandleStatus';
import { isLocale } from '@/constants/locales';
import { adaHandlesEnabled } from '@/lib/adaHandleSwitch';
import { siteTitle } from '@/lib/brandMetadata';
import { voterHandleName } from '@/lib/voterHandle';
export const dynamic = 'force-dynamic';

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ handle?: string; status?: string }>;
};

export async function generateMetadata({
  params,
  searchParams,
}: Props): Promise<Metadata> {
  const [{ locale }, query] = await Promise.all([params, searchParams]);
  if (!isLocale(locale)) notFound();
  const t = await getTranslations({ locale, namespace: 'voter' });
  return {
    title: {
      absolute: siteTitle(
        t(query.status === '503' ? 'handleLookupFailed' : 'handleNotHeldPage'),
      ),
    },
    robots: { index: false, follow: false },
  };
}

/** The loopback page behind `/voters/$name`'s 404 and 503 (voterHandleRoute). */
export default async function VoterHandleStatusPage({ searchParams }: Props) {
  // With the site switch off no route leads here; do not echo a handle.
  if (!adaHandlesEnabled()) notFound();
  const query = await searchParams;
  // Only a valid name is echoed back to the reader.
  const handle = voterHandleName(`$${query.handle ?? ''}`) || '';
  return (
    <VoterHandleStatus
      handle={handle}
      status={query.status === '503' ? 503 : 404}
    />
  );
}
