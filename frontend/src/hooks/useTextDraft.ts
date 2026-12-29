'use client';
import { useEffect, useRef, useState } from 'react';
import { draftOwner } from '@/lib/accountDrafts';
import {
  inDraftOrder,
  loadTextDraft,
  removeTextDraft,
  saveTextDraft,
  type TextDraft,
  type TextDraftScope,
} from '@/lib/textDraft';
import type { UploadReceipt } from '../../../backend/src/attachment/upload-contract';

const EMPTY: TextDraft = { text: '', uploads: [] };

/**
 * Text and its picture receipts, kept on this device for one account and
 * network until the server confirms the send or the person empties the box.
 * Typing never waits for storage, and nothing is kept without an id.
 */
export function useTextDraft(id?: string) {
  // Captured at mount: a render after an owner change must not write into the new account.
  const [scope] = useState<TextDraftScope | null>(() => {
    const owner = draftOwner();
    return owner && id ? { ...owner, id } : null;
  });
  const [draft, setDraft] = useState(EMPTY);
  const live = useRef(EMPTY);
  const edits = useRef(0);
  const revision = useRef<string>(undefined);

  const show = (next: TextDraft) => {
    live.current = next;
    setDraft(next);
  };
  const change = (next: TextDraft) => {
    show(next);
    if (!scope) return;
    const edit = ++edits.current;
    void inDraftOrder(async () => {
      if (edit !== edits.current) return;
      if (live.current.text) {
        const saved = await saveTextDraft(scope, live.current);
        if (saved) revision.current = saved.revision;
      } else if (revision.current) {
        await removeTextDraft(revision.current);
        revision.current = undefined;
      }
    });
  };

  useEffect(() => {
    if (!scope) return;
    void inDraftOrder(() => loadTextDraft(scope)).then((kept) => {
      if (!kept || (kept.revision && kept.revision === revision.current))
        return;
      revision.current = kept.revision;
      const typed = live.current;
      // Someone who typed before the draft arrived keeps both.
      show({
        text: [kept.text, typed.text].filter(Boolean).join('\n\n'),
        uploads: [...kept.uploads, ...typed.uploads],
      });
    });
  }, [scope]);

  return {
    ...draft,
    setText: (text: string) => change({ ...live.current, text }),
    addUpload: (receipt: UploadReceipt) =>
      change({
        ...live.current,
        uploads: [...live.current.uploads, receipt],
      }),
    /** Call only once the server confirmed `sent`. Text it did not get stays. */
    clear: (sent: string) => {
      if (live.current.text === sent) change(EMPTY);
    },
  };
}
