'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { RationaleChoices } from './RationaleChoices';
import { DateValue } from '@/components/formatting/Values';
import { getRationaleNotes } from '@/services/requests/getRationaleNotes';
import type { RationaleNoteCard } from '@/lib/noteRationale.types';

export function RationaleNotePicker({
  drepId,
  onSelect,
  onWrite,
  onClose,
  finalFocus,
  voteContext,
  notesOnly = false,
}: {
  voteContext: string;
  drepId: string;
  onSelect: (id: number, title: string) => void;
  onWrite?: () => void;
  notesOnly?: boolean;
  onClose: () => void;
  finalFocus: () => HTMLElement | null;
}) {
  const t = useTranslations('noteRationale');
  const [mode, setMode] = useState<'source' | 'notes'>(
    notesOnly ? 'notes' : 'source',
  );
  const [notes, setNotes] = useState<RationaleNoteCard[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState('');
  const [retry, setRetry] = useState(0);
  const body = useRef<HTMLDivElement>(null);
  const request = useRef<AbortController | null>(null);
  // The first note of a newly loaded page, focused once React has rendered it.
  const focusNext = useRef<RationaleNoteCard['id'] | null>(null);
  const hint = useId();
  const load = async (after?: string) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setFailed(false);
    try {
      const page = await getRationaleNotes(drepId, after, controller.signal);
      if (controller.signal.aborted) return;
      const previous = after ? notes : [];
      const additions = page.notes.filter(
        (note) => !previous.some((old) => old.id === note.id),
      );
      if (after && additions[0]) focusNext.current = additions[0].id;
      setNotes([...previous, ...additions]);
      setCursor(page.nextCursor);
    } catch {
      if (!controller.signal.aborted) setFailed(true);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  };
  useEffect(() => {
    // After commit, not in a frame callback: a frame can fire before React has
    // rendered the new page on a busy device, leaving focus on the title.
    const id = focusNext.current;
    if (id === null) return;
    focusNext.current = null;
    body.current
      ?.querySelector<HTMLElement>(`[data-choice-id="${id}"] [role="radio"]`)
      ?.focus();
  }, [notes]);
  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) return load();
    });
    return () => {
      active = false;
      request.current?.abort();
    };
    // The chooser is remounted for each owner session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drepId, retry]);
  const hintText = loading
    ? t('loadingNotes')
    : failed
      ? t('loadFailed')
      : !notes.length
        ? t('noNotes')
        : t('chooseNoteHint');
  return (
    <Modal
      noteDialog
      open
      size="rationale"
      title={t(mode === 'source' ? 'chooseSource' : 'chooseNote')}
      focusTitle
      finalFocus={finalFocus}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      actions={
        <div className="gap-space-3 flex w-full flex-col">
          {mode === 'notes' && !selected && <p id={hint}>{hintText}</p>}
          <div className="gap-space-3 flex flex-col md:flex-row">
            {mode === 'notes' && (
              <Button
                disabled={!notes.some((note) => String(note.id) === selected)}
                aria-describedby={!selected ? hint : undefined}
                onClick={() => {
                  const note = notes.find(
                    (note) => note.id === Number(selected),
                  );
                  if (note) onSelect(note.id, note.title);
                }}
              >
                {t('continue')}
              </Button>
            )}
            <Button
              variant="secondary"
              onClick={() =>
                mode === 'notes' && !notesOnly ? setMode('source') : onClose()
              }
            >
              {t(mode === 'notes' && !notesOnly ? 'back' : 'cancel')}
            </Button>
          </div>
        </div>
      }
    >
      <div ref={body} className="gap-space-4 flex flex-col">
        <p translate="no" lang="" className="type-body-strong wrap-anywhere">
          {voteContext}
        </p>
        {mode === 'source' ? (
          <>
            <Button variant="secondary" onClick={onWrite}>
              {t('writeText')}
            </Button>
            <Button
              variant="secondary"
              disabled={loading || failed || !notes.length}
              aria-describedby={hint}
              onClick={() => setMode('notes')}
            >
              <span className="whitespace-normal">{t('useNote')}</span>
            </Button>
            <p id={hint} role="status">
              {loading || failed || !notes.length ? hintText : t('copyInfo')}
            </p>
          </>
        ) : (
          <>
            <p>{t('copyInfo')}</p>
            <RationaleChoices
              label={t('chooseNote')}
              value={selected}
              onValueChange={setSelected}
              options={notes.map((note) => ({
                value: String(note.id),
                label: (
                  <span
                    data-note-id={note.id}
                    className="min-w-0 wrap-anywhere"
                  >
                    <span translate="no" lang="">
                      {note.title}
                    </span>
                    <span className="type-caption block">
                      <DateValue value={note.createdAt} /> ·{' '}
                      {t(`sharing.${note.sharing}`)}
                    </span>
                  </span>
                ),
              }))}
            />
            {loading && (
              <div
                aria-label={t('loadingNotes')}
                className="bg-surface-sunken h-24 animate-pulse"
              />
            )}
            {!!cursor && !failed && (
              <Button
                variant="secondary"
                disabled={loading}
                onClick={() => void load(cursor)}
              >
                {t('moreNotes')}
              </Button>
            )}
          </>
        )}
        {failed && (
          <>
            <p role="alert">{t('loadFailed')}</p>
            <Button
              variant="secondary"
              onClick={() =>
                notes.length && cursor
                  ? void load(cursor)
                  : setRetry((n) => n + 1)
              }
            >
              {t('retry')}
            </Button>
          </>
        )}
      </div>
    </Modal>
  );
}
