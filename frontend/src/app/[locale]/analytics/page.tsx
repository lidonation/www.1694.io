import { ComingLater } from '@/components/layout/ComingLater';
import { comingLaterMetadata, getComingLaterProps } from '@/lib/comingLater';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  return comingLaterMetadata((await params).locale, 'analytics');
}

export default async function Page() {
  return <ComingLater {...await getComingLaterProps('analytics')} />;
}
