import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import type { Locale } from '@/constants/locales';
import { loadProposalDetail } from '@/services/requests/getProposalDetail';
import {
  canonicalProposalId,
  normalizeProposalRouteId,
} from '@/lib/proposalDetail';
import { proposalDetailMetadata } from '@/lib/proposalMetadata';
import { getOgImageHash } from '@/services/requests/ogImages';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: Locale; id: string }>;
}) {
  const { locale, id: routeId } = await params;
  const id = normalizeProposalRouteId(routeId);
  // The image hash is read beside the record, so neither waits on the other.
  const [t, detail, hash] = await Promise.all([
    getTranslations({ locale, namespace: 'proposalDetail' }),
    loadProposalDetail(id),
    getOgImageHash('budget-proposal', canonicalProposalId(id), locale),
  ]);
  return proposalDetailMetadata(locale, id, detail, t('proposal'), hash);
}

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
