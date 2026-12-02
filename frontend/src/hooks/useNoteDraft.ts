'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { FieldValues, UseFormReturn } from 'react-hook-form';
import { draftOwner } from '@/lib/accountDrafts';
import {
  clearNoteDraft,
  loadNoteDraft,
  ownsNoteDraft,
  saveNoteDraft,
} from '@/lib/noteDraft';
import { setNoteDraftRecovery } from '@/lib/noteDraftRecovery';
import { restoredNoteValues } from '@/lib/noteComposer';
import type {
  NoteDraftScope,
  NoteDraftState,
  NoteLeaveDetails,
} from '@/lib/noteDraft.types';

export function useNoteDraft<T extends FieldValues>({
  drepId,
  noteId = 'new',
  form,
  seed,
  baseVersion,
}: {
  drepId: string;
  noteId?: string;
  form: Pick<UseFormReturn<T>, 'watch' | 'reset' | 'getValues'>;
  seed: T | null;
  /** Edit only: the published version the form's values are based on. */
  baseVersion?: () => number | null;
}) {
  const { watch, reset, getValues } = form;
  const scope = useMemo<NoteDraftScope | null>(() => {
    const owner = draftOwner();
    return owner && drepId ? { ...owner, drepId, noteId } : null;
  }, [drepId, noteId]);
  const [loadedScope, setLoadedScope] = useState<NoteDraftScope | null>(null);
  const [state, setState] = useState<NoteDraftState>('none');
  const [restoredAt, setRestoredAt] = useState<number | null>(null);
  const [restoredBaseVersion, setRestoredBaseVersion] = useState<number | null>(
    null,
  );
  const baseVersionRef = useRef(baseVersion);
  useEffect(() => {
    baseVersionRef.current = baseVersion;
  }, [baseVersion]);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const revision = useRef(0);
  const saved = useRef(false);
  const alive = useRef(false);
  const baseline = useRef(seed);
  const seedRef = useRef(seed);
  useEffect(() => {
    seedRef.current = seed;
  }, [seed]);
  const seeded = seed !== null;
  const ready = !scope || (seeded && loadedScope === scope);
  useEffect(() => {
    alive.current = true;
    baseline.current = seedRef.current;
    saved.current = false;
    setNoteDraftRecovery({ edit: noteId !== 'new', saved: false });
    if (!scope || !seeded) {
      return () => {
        alive.current = false;
      };
    }
    let cancelled = false;
    const loading = loadNoteDraft(scope).then((draft) => {
      if (cancelled || !ownsNoteDraft(scope)) return;
      setRestoredAt(draft?.savedAt ?? null);
      setRestoredBaseVersion(draft?.baseVersion ?? null);
      setState(draft ? 'saved' : 'none');
      if (draft) {
        reset({ ...seedRef.current, ...draft.values } as T, {
          keepDefaultValues: true,
        });
        saved.current = true;
        setNoteDraftRecovery({ edit: noteId !== 'new', saved: true });
      }
      setLoadedScope(scope);
    });
    queue.current = loading;
    return () => {
      cancelled = true;
      alive.current = false;
    };
  }, [scope, seeded, reset, noteId]);
  useEffect(() => {
    if (!ready || !scope) return;
    const subscription = watch((values, { type }) => {
      if (type !== 'change' || !ownsNoteDraft(scope)) return;
      const input = restoredNoteValues(values);
      const current = ++revision.current;
      saved.current = false;
      setNoteDraftRecovery({ edit: noteId !== 'new', saved: false });
      setState('saving');
      queue.current = queue.current.then(async () => {
        if (current !== revision.current || !ownsNoteDraft(scope)) return;
        const draft = await saveNoteDraft(
          scope,
          input,
          baseVersionRef.current?.() ?? null,
        );
        if (
          current !== revision.current ||
          !alive.current ||
          !ownsNoteDraft(scope)
        )
          return;
        setNoteDraftRecovery({ edit: noteId !== 'new', saved: !!draft });
        saved.current = !!draft;
        setState(draft ? 'saved' : 'failed');
      });
    });
    return () => subscription.unsubscribe();
  }, [ready, scope, watch, noteId]);
  const clear = async (updateBaseline = true) => {
    ++revision.current;
    await queue.current;
    const removed = scope ? await clearNoteDraft(scope) : false;
    saved.current = false;
    setNoteDraftRecovery(null);
    if (alive.current) {
      setState(removed ? 'none' : 'failed');
      if (removed) {
        setRestoredAt(null);
        setRestoredBaseVersion(null);
        if (updateBaseline) baseline.current = getValues();
      }
    }
    return removed;
  };
  const discard = async () => {
    const removed = await clear(false);
    if (removed) reset(baseline.current ?? undefined);
    return removed;
  };
  const leaveDetails = (): NoteLeaveDetails => ({
    edit: noteId !== 'new',
    saved: saved.current,
    copy: () => JSON.stringify(restoredNoteValues(getValues()), null, 2),
  });
  return {
    ready,
    state: ready ? state : 'none',
    restoredAt: ready ? restoredAt : null,
    restoredBaseVersion: ready ? restoredBaseVersion : null,
    clear,
    discard,
    leaveDetails,
  };
}
