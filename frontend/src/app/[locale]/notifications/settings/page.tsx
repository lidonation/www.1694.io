import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { NotificationSettingsPage } from '@/components/notifications/NotificationSettingsPage';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({
    locale,
    namespace: 'notificationMenu.settingsPage',
  });
  return { title: t('title'), robots: { index: false, follow: false } };
}

export default function Page() {
  return <NotificationSettingsPage />;
}
