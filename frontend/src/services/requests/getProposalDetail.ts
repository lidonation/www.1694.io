import { cache } from 'react';
import { isNumericProposalId } from '@/lib/cycleProposalList';
import { urls } from '@/constants/urls';
import {
  canonicalProposalId,
  detailFromEnvelope,
  type ProposalDetailResult,
} from '@/lib/proposalDetail';

async function read(path: string) {
  try {
    const response = await fetch(
      `${urls.baseServerUrl.replace(/\/$/, '')}/${path}`,
      {
        cache: 'no-store',
        credentials: 'omit',
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
        headers: { Accept: 'application/json' },
      },
    );
    if (!response.ok) return { status: response.status, detail: null };
    return {
      status: response.status,
      detail: detailFromEnvelope(await response.json()),
    };
  } catch {
    return { status: 0, detail: null };
  }
}
export async function getProposalDetail(
  id: string,
): Promise<ProposalDetailResult> {
  const encoded = encodeURIComponent(canonicalProposalId(id));
  const numeric = isNumericProposalId(id);
  const primary = await read(
    `actions-proposals/${numeric ? '' : 'records/'}${encoded}`,
  );
  if (primary.detail) return { status: 'found', value: primary.detail };
  if (!numeric)
    return { status: primary.status === 404 ? 'not-found' : 'failed' };
  const fallback = await read(`actions-proposals/records/${encoded}`);
  if (fallback.detail)
    return {
      status: 'found',
      value: { ...fallback.detail, sourceFailed: true },
    };
  return {
    status:
      primary.status === 404 && fallback.status === 404
        ? 'not-found'
        : 'failed',
  };
}
export const loadProposalDetail = cache(getProposalDetail);
