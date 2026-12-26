import { getRouteMessages } from '@/components/providers/RouteMessages';
import { ScopedMessagesProvider } from '@/components/providers/ScopedMessagesProvider';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { isLocale } from '@/constants/locales';
import { WebpageJsonLd } from '@/components/seo/WebpageJsonLd';
import { aboutDrepsData } from '@/lib/webpageStructuredData';
import AboutDreps from '@/components/learn/AboutDreps';
import { editorialMetadata } from '@/lib/editorialMetadata';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return editorialMetadata(locale, 'aboutDreps');
}

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = await getTranslations({ locale, namespace: 'learn.aboutDreps' });
  const messages = await getRouteMessages(locale, ['learn']);
  return (
    <ScopedMessagesProvider messages={messages}>
      <WebpageJsonLd
        data={aboutDrepsData(locale, {
          home: t('home'),
          learn: t('learn'),
          title: t('title'),
          lead: t('lead'),
        })}
      />
      <AboutDreps />
    </ScopedMessagesProvider>
  );
}
