import { z } from 'zod';
import type { Anchor } from '@meshsdk/common';
import { checklistDraftSchema } from './votingCenter/constitutionChecklist.types';
import { generateAnchor } from './generateAnchor';
import type {
  RationaleDraft,
  RationaleScope,
} from './votingCenterRationale.types';

export const ipfsRationaleUrl = z
  .string()
  .regex(/^ipfs:\/\/(?:b[a-z2-7]{20,110}|Qm[1-9A-HJ-NP-Za-km-z]{44})$/);
const draftSchema = z.object({
  text: z.string(),
  privateSource: z.boolean(),
  checklist: checklistDraftSchema.optional().catch(undefined),
  unsynced: z.boolean().optional().catch(undefined),
  publication: z
    .object({ url: ipfsRationaleUrl, hash: z.string().regex(/^[0-9a-f]{64}$/) })
    .nullable(),
});

const draftKey = ({ network, credential, actionRef, role }: RationaleScope) =>
  `1694.votingCenter.rationale.v1:${network}:${role ? `${role}:` : ''}${credential}:${actionRef}`;

export function readRationaleDraft(
  scope: RationaleScope,
): RationaleDraft | null {
  try {
    const parsed = draftSchema.safeParse(
      JSON.parse(window.localStorage.getItem(draftKey(scope)) ?? 'null'),
    );
    if (!parsed.success) return null;
    return { ...parsed.data, publication: parsed.data.publication ?? null };
  } catch {
    return null;
  }
}

export function saveRationaleDraft(
  scope: RationaleScope,
  draft: RationaleDraft,
): boolean {
  try {
    if (!draft.text && !draft.checklist)
      window.localStorage.removeItem(draftKey(scope));
    else window.localStorage.setItem(draftKey(scope), JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

/** A device-local publication, not evidence that a vote has been sent. */
export function readPublishedRationaleAnchor(
  scope: RationaleScope,
): Anchor | null {
  const publication = readRationaleDraft(scope)?.publication;
  return publication ? generateAnchor(publication.url, publication.hash) : null;
}
