import { getTranslations } from 'next-intl/server';
import { DrepRegistration } from '@/components/dreps/DrepRegistration';

export async function generateMetadata() {
  const t = await getTranslations('drepRegistration');
  return { title: t('title'), robots: { index: false, follow: true } };
}

export default function Page() {
  return <DrepRegistration />;
}
