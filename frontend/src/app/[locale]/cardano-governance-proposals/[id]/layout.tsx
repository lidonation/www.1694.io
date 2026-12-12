import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import type { Locale } from '@/constants/locales';
import { loadProposalDetail } from '@/services/requests/getProposalDetail';
import { normalizeProposalRouteId } from '@/lib/proposalDetail';
import { proposalDetailMetadata } from '@/lib/proposalMetadata';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: Locale; id: string }>;
}) {
  const { locale, id: routeId } = await params;
  const id = normalizeProposalRouteId(routeId);
  const t = await getTranslations({ locale, namespace: 'proposalDetail' });
  return proposalDetailMetadata(
    locale,
    id,
    await loadProposalDetail(id),
    t('proposal'),
  );
}

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
