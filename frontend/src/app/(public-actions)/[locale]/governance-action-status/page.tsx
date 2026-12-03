import { getTranslations } from 'next-intl/server';
import type { Locale } from '@/constants/locales';
import { GovernanceActionError } from '@/components/governance/GovernanceActionError';
type Props = {
  params: Promise<{ locale: Locale }>;
  searchParams: Promise<{ status?: string; id?: string }>;
};
export async function generateMetadata({ params, searchParams }: Props) {
  const t = await getTranslations({
    locale: (await params).locale,
    namespace: 'governanceActionRoutes',
  });
  return {
    title: t(
      (await searchParams).status === '503' ? 'unavailable' : 'notFound',
    ),
    robots: { index: false, follow: true },
  };
}
export default async function Page({ searchParams }: Props) {
  const { status, id } = await searchParams;
  return (
    <GovernanceActionError status={status === '503' ? 503 : 404} id={id} />
  );
}
