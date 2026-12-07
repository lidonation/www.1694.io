import { getTranslations } from 'next-intl/server';
import { RouteSkeleton } from '@/components/ui/ShapedLoader';

export default async function Loading() {
  const t = await getTranslations('system');
  return <RouteSkeleton label={t('loadingPage')} shape="proposals" />;
}
