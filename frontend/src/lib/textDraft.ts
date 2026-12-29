import { accountDraftKey, draftOwner, type DraftOwner } from './accountDrafts';
import {
  loadProfileDraft,
  removeTextDrafts,
  saveProfileDraft,
  type ProfileDraft,
} from './profileDraft';
import type { UploadReceipt } from '../../../backend/src/attachment/upload-contract';

export const TEXT_DRAFT_MAX_AGE = 30 * 24 * 60 * 60 * 1000;

export type TextDraftScope = DraftOwner & { id: string };
export type TextDraft = { text: string; uploads: UploadReceipt[] };
export type KeptTextDraft = TextDraft & { revision?: string };

const storageScope = ({ id, ...owner }: TextDraftScope) => ({
  ...owner,
  drepId: '',
  textDraftId: id,
});
const isOwner = ({ stakeAddress, network }: TextDraftScope) => {
  const owner = draftOwner();
  return owner?.stakeAddress === stakeAddress && owner.network === network;
};
const kept = ({ values, revision }: ProfileDraft): KeptTextDraft => ({
  text: typeof values.text === 'string' ? values.text : '',
  uploads: Array.isArray(values.uploads) ? values.uploads : [],
  revision,
});

let queue: Promise<unknown> = Promise.resolve();
/** Runs after every earlier draft task, so a reopened box reads the last edit. */
export function inDraftOrder<T>(task: () => Promise<T>): Promise<T> {
  const result = queue.then(task);
  queue = result.catch(() => undefined);
  return result;
}

/** Drafts nobody edited for 30 days, whichever account wrote them (#896). */
export const removeExpiredTextDrafts = () =>
  removeTextDrafts(({ savedAt }) => Date.now() - savedAt > TEXT_DRAFT_MAX_AGE);

export async function saveTextDraft(scope: TextDraftScope, draft: TextDraft) {
  const saved = await saveProfileDraft(storageScope(scope), {
    values: draft,
    baseHash: null,
  });
  return saved && kept(saved);
}

/** Leaves a newer draft that another tab saved in the same place. */
export const removeTextDraft = (saved: string) =>
  removeTextDrafts(({ revision }) => revision === saved);

export async function loadTextDraft(
  scope: TextDraftScope,
): Promise<KeptTextDraft | null> {
  await removeExpiredTextDrafts();
  const draft = await loadProfileDraft(storageScope(scope));
  return draft ? kept(draft) : moveTabDraft(scope);
}

/** Before #899 these drafts were kept in the tab. One still open keeps its text. */
async function moveTabDraft(scope: TextDraftScope) {
  const key = isOwner(scope) && accountDraftKey(scope.id);
  if (!key) return null;
  try {
    const text = sessionStorage.getItem(key);
    if (!text) return null;
    const uploads = JSON.parse(
      sessionStorage.getItem(`${key}:pictures`) || '[]',
    );
    const saved = await saveTextDraft(scope, { text, uploads });
    if (!saved) return { text, uploads };
    sessionStorage.removeItem(key);
    sessionStorage.removeItem(`${key}:pictures`);
    return saved;
  } catch {
    return null;
  }
}
