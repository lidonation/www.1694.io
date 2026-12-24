import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { EmailLinkPage } from '@/components/notifications/EmailLinkPage';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({
    locale,
    namespace: 'notificationMenu.emailPage',
  });
  return {
    title: t('title'),
    robots: { index: false, follow: false },
    referrer: 'no-referrer',
  };
}

export default function Page() {
  return <EmailLinkPage />;
}
