import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import CipReader from '@/components/1694.io/CipReader';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'learn' });
  return { title: t('cip1694') };
}

export default function Page() {
  return <CipReader />;
}
