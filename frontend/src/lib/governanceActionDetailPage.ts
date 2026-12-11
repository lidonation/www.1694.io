import { cache } from 'react';
import { notFound, permanentRedirect } from 'next/navigation';
import type { Locale } from '@/constants/locales';
import { getGovernanceActionDetail } from '@/services/requests/governanceActions';
import { canonicalGovernanceActionId } from './governanceActionId';
import { governanceActionPath } from './governanceActionRoute';

export const readActionDetail = cache(getGovernanceActionDetail);
export async function loadActionDetail(locale: Locale, id: string) {
  const canonical = canonicalGovernanceActionId(id);
  if (!canonical) notFound();
  if (canonical !== id)
    permanentRedirect(`/${locale}${governanceActionPath}/${canonical}`);
  const result = await readActionDetail(canonical);
  if (result.kind === 'not-found') notFound();
  return result.kind === 'ok' ? result.data : null;
}
