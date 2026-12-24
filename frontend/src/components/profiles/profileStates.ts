import { isVotingOptionView } from '@/lib/drepDisplay';
import { convertHexToCIP129 } from '@/lib/utils';
import type { SingleDRep } from '../../../types/api';

export function profileKind(
  drep?: Pick<SingleDRep, 'view' | 'type' | 'has_script'>,
): 'drep' | 'scripted' | 'automatic' {
  if (drep?.type === 'voting_option' || isVotingOptionView(drep?.view))
    return 'automatic';
  if (drep?.type === 'scripted' || String(drep?.has_script) === 'true')
    return 'scripted';
  return 'drep';
}

/** The ID a profile shows under the DRep's name: CIP-129 when it can be built. */
export function profilePrimaryId(
  drep: Pick<SingleDRep, 'view' | 'type' | 'has_script' | 'chain_id'>,
): string | null {
  return drep.chain_id
    ? convertHexToCIP129(
        profileKind(drep) === 'scripted',
        drep.chain_id.slice(-56),
      ) || drep.view
    : drep.view;
}

export type MetadataState =
  | { kind: 'loading' }
  | { kind: 'absent' }
  | { kind: 'failed'; retryable: boolean }
  | { kind: 'malformed' }
  | { kind: 'present'; body: Record<string, unknown> };

export function profileMetadataState({
  loading,
  error,
  metadata,
}: {
  loading: boolean;
  error?: unknown;
  metadata?: unknown;
}): MetadataState {
  if (loading) return { kind: 'loading' };
  if (error) {
    const status = (error as { response?: { status?: number } }).response
      ?.status;
    return status === 422
      ? { kind: 'malformed' }
      : {
          kind: 'failed',
          retryable:
            !status ||
            status === 404 ||
            status === 408 ||
            status === 429 ||
            status >= 500,
        };
  }
  if (metadata == null) return { kind: 'absent' };
  if (typeof metadata !== 'object' || Array.isArray(metadata))
    return { kind: 'malformed' };
  const body = (metadata as { body?: unknown }).body;
  if (!body || typeof body !== 'object' || Array.isArray(body))
    return { kind: 'malformed' };
  const fields = body as Record<string, unknown>;
  if (fields.references != null && !Array.isArray(fields.references))
    return { kind: 'malformed' };
  return { kind: 'present', body: fields };
}
