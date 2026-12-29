'use client';

import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { useTranslations } from 'next-intl';
import {
  LoadingPlaceholder,
  Skeleton,
} from '@/components/ui/LoadingPlaceholder';
import { Toggle } from '@ui-sdk/react/toggle';
import { useProfileOwnership } from '@/hooks/useProfileOwnership';
import {
  notesSharing,
  notesSharingQuery,
  readNotesSharing,
  type NotesSharing,
} from '@/lib/profileNotesSharing';
import { PATHS } from '@/constants/paths';
import { NoteOwnerActions } from './NoteOwnerActions';
import { Button } from '@ui-sdk/react/button';
import { sessionGeneration } from '@/auth/sessionState';
import { useAuth } from '@/context/authContext';
import { Link } from '@/navigation';
import { isPlainClick } from '@/lib/directoryReturn';
import { profileTabPath } from '@/lib/profileTabs';
import { cx, focusRing, outlinedControl } from '@/components/ui/classes';
import {
  getProfileNotes,
  loadOlderProfileNotes,
  loadProfileNotes,
  readNotesPage,
  type ProfileNoteCard,
  type ProfileNotesList,
} from '@/services/requests/getProfileNotes';
import { NoteListCard } from './NoteListCard';
import { NotesSideColumn } from './NotesSideColumn';
import { NoteDeletedBanner } from './NoteDeletedBanner';
import {
  clearNoteDeleteReceipt,
  readNoteDeleteReceipt,
  withoutDeletedNote,
} from '@/lib/noteDeletion';

type Props = {
  drepId: string;
  profileId: number | null;
  author: string;
  opening: ProfileNotesList | null;
  requestedPage?: number;
};

type ReturnPosition = { id: number; top: number };
const returnKey = '__1694ProfileNotesReturn';
const sharingLabels = {
  everyone: 'everyone',
  delegators: 'delegatorsOnly',
  myself: 'onlyYou',
} as const;
const sharingFor = (key: string | null) =>
  key === null ? undefined : readNotesSharing(new URLSearchParams(key));
const olderControl = cx(
  'type-label rounded-pill inline-flex min-h-11 items-center px-space-4',
  outlinedControl,
);

function NoteCardPlaceholder() {
  return (
    <div
      data-note-placeholder=""
      className="border-border-subtle rounded-large space-y-space-4 p-space-5 border"
    >
      <Skeleton className="h-5 w-1/4" />
      <Skeleton className="h-8 w-3/4" />
      <Skeleton className="h-20 w-full" />
    </div>
  );
}

export function NoteList({
  entries,
  onRead,
  ownerDrepId,
  loadingOlder = false,
  onDeleted,
  fallbackFocus,
}: {
  loadingOlder?: boolean;
  ownerDrepId?: string;
  onDeleted?: (note: ProfileNoteCard) => void;
  fallbackFocus?: () => HTMLElement | null;
  entries: { note: ProfileNoteCard; href: string; author?: string }[];
  onRead?: (
    event: MouseEvent<HTMLAnchorElement>,
    note: ProfileNoteCard,
  ) => void;
}) {
  return (
    <ol
      role="list"
      className="wide:grid wide:grid-cols-2 wide:gap-space-5 wide:space-y-0 space-y-space-4 list-none"
    >
      {entries.map(({ note, href, author }) => (
        <li key={note.id} className="min-w-0">
          <NoteListCard
            note={note}
            href={href}
            author={author}
            actions={
              ownerDrepId && (
                <NoteOwnerActions
                  drepId={ownerDrepId}
                  noteId={note.id}
                  title={note.title}
                  sharing={note.sharing}
                  responseCount={note.responseCount}
                  onDeleted={onDeleted && (() => onDeleted(note))}
                  fallbackFocus={fallbackFocus}
                />
              )
            }
            onRead={onRead && ((event) => onRead(event, note))}
          />
        </li>
      ))}
      {loadingOlder &&
        Array.from({ length: 6 }, (_, index) => (
          <li
            key={`loading-${index}`}
            aria-hidden="true"
            className={cx(
              'wide:block hidden',
              index === 0 && 'wide:col-start-1',
            )}
          >
            <NoteCardPlaceholder />
          </li>
        ))}
    </ol>
  );
}

export function ProfileNotesTab(props: Props) {
  const { isAuthenticated } = useAuth();
  const ownership = useProfileOwnership(props.drepId);
  const [selection, setSelection] = useState<NotesSharing[]>([...notesSharing]);
  useEffect(() => {
    // Requests compare selections by value, so a new array never refetches.
    const restore = () =>
      setSelection(
        readNotesSharing(new URLSearchParams(window.location.search)),
      );
    restore();
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, []);
  const choose = (next: NotesSharing[]) => {
    const url = new URL(window.location.href);
    url.searchParams.delete('sharing');
    url.searchParams.delete('page');
    for (const [key, value] of new URLSearchParams(notesSharingQuery(next)))
      url.searchParams.append(key, value);
    window.history.pushState(null, '', url);
    setSelection(next);
  };
  const generation = isAuthenticated ? sessionGeneration() : null;
  const ownerConfirmed = ownership.state === 'owner-claimed';
  return (
    <NotesReader
      key={`${props.drepId}:${props.requestedPage ?? 1}:${generation ?? 'anonymous'}:${ownerConfirmed}`}
      {...props}
      ownerConfirmed={ownerConfirmed}
      selection={selection}
      onSelection={choose}
      credentials={generation === null ? 'omit' : 'include'}
    />
  );
}

function NotesReader({
  drepId,
  profileId,
  author,
  opening,
  credentials,
  ownerConfirmed,
  selection,
  onSelection,
}: Props & {
  credentials: 'omit' | 'include';
  ownerConfirmed: boolean;
  selection: NotesSharing[];
  onSelection: (values: NotesSharing[]) => void;
}) {
  const t = useTranslations('profileNotes');
  const { requestSignIn } = useAuth();
  const [list, setList] = useState(opening);
  const [deleted, setDeleted] = useState(() => readNoteDeleteReceipt(drepId));
  const [attempt, setAttempt] = useState(0);
  const [older, setOlder] = useState(false);
  const [error, setError] = useState<'initial' | 'older' | null>(null);
  const [added, setAdded] = useState<{ id: number; count: number } | null>(
    null,
  );
  const root = useRef<HTMLElement>(null);
  const request = useRef<AbortController>(null);
  const busy = useRef(false);
  const restore = useRef<ReturnPosition | null>(null);
  const path = profileTabPath(drepId, 'notes');
  // Only a confirmed owner's credentialed request carries the Show selection.
  const sharingKey =
    ownerConfirmed && credentials === 'include'
      ? notesSharingQuery(selection)
      : null;

  useEffect(() => {
    const controller = new AbortController();
    request.current = controller;
    const pages = new URLSearchParams(window.location.search).getAll('page');
    const target = readNotesPage(pages.length === 1 ? pages[0] : undefined);
    const position: ReturnPosition | undefined =
      window.history.state?.[returnKey];
    restore.current =
      position &&
      Number.isSafeInteger(position.id) &&
      Number.isFinite(position.top)
        ? position
        : null;
    if (
      profileId !== null &&
      (attempt > 0 ||
        credentials === 'include' ||
        !opening ||
        (opening.nextCursor && target > opening.loadedPages))
    ) {
      const signal = AbortSignal.any([
        controller.signal,
        AbortSignal.timeout(9000),
      ]);
      busy.current = true;
      const sharing = sharingFor(sharingKey);
      void loadProfileNotes(target, (cursor) =>
        getProfileNotes(profileId, cursor, credentials, signal, sharing),
      ).then(
        (loaded) => {
          if (controller.signal.aborted) return;
          busy.current = false;
          setList(
            loaded.reader === 'owner' && !ownerConfirmed ? opening : loaded,
          );
        },
        () => {
          if (controller.signal.aborted) return;
          busy.current = false;
          setError('initial');
        },
      );
    }
    return () => {
      controller.abort();
      request.current = null;
      busy.current = false;
    };
  }, [credentials, opening, profileId, attempt, ownerConfirmed, sharingKey]);

  useEffect(() => {
    if (deleted) clearNoteDeleteReceipt(drepId);
  }, [deleted, drepId]);

  useEffect(() => {
    if (added)
      root.current
        ?.querySelector<HTMLElement>(`#note-card-${added.id}`)
        ?.focus();
  }, [added]);

  useEffect(() => {
    const position = restore.current;
    if (!position || !list || busy.current) return;
    const card = root.current?.querySelector<HTMLElement>(
      `#note-card-${position.id}`,
    );
    // Loading has settled: a note that is gone no longer holds the position.
    restore.current = null;
    const state = { ...window.history.state };
    delete state[returnKey];
    window.history.replaceState(state, '');
    card?.focus({ preventScroll: true });
    window.scrollTo({ top: position.top, behavior: 'instant' });
  }, [list, error]);

  const rememberPosition = (
    event: MouseEvent<HTMLAnchorElement>,
    note: ProfileNoteCard,
  ) => {
    if (isPlainClick(event)) {
      const position: ReturnPosition = { id: note.id, top: window.scrollY };
      window.history.replaceState(
        { ...window.history.state, [returnKey]: position },
        '',
      );
    }
  };

  const loadOlder = async (event: MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainClick(event) || !list || profileId === null || !request.current)
      return;
    event.preventDefault();
    if (busy.current) return;
    busy.current = true;
    setOlder(true);
    setAdded(null);
    setError(null);
    const controller = request.current;
    const signal = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(9000),
    ]);
    const sharing = sharingFor(sharingKey);
    try {
      const next = await loadOlderProfileNotes(list, (cursor) =>
        getProfileNotes(profileId, cursor, credentials, signal, sharing),
      );
      if (controller.signal.aborted) return;
      const url = new URL(window.location.href);
      url.searchParams.set('page', String(list.loadedPages + 1));
      window.history.replaceState(null, '', url);
      const previousIds = new Set(list.notes.map(({ id }) => id));
      const newNotes =
        next.reader === list.reader
          ? next.notes.filter(({ id }) => !previousIds.has(id))
          : [];
      setAdded(
        newNotes.length > 0
          ? { id: newNotes[0].id, count: newNotes.length }
          : null,
      );
      setList(next.reader === 'owner' && !ownerConfirmed ? opening : next);
    } catch {
      if (controller.signal.aborted) return;
      // The failed continuation may have followed an access change.
      const restricted = list.reader === 'owner' || list.reader === 'delegator';
      if (restricted) setList(opening);
      setError(restricted && !opening ? 'initial' : 'older');
    } finally {
      if (!controller.signal.aborted) {
        busy.current = false;
        setOlder(false);
      }
    }
  };

  const noteDeleted = (note: ProfileNoteCard) => {
    request.current?.abort();
    busy.current = false;
    setAdded(null);
    setDeleted(
      readNoteDeleteReceipt(drepId) ?? { id: note.id, title: note.title },
    );
    setList((current) => current && withoutDeletedNote(current, note.id));
    setError(null);
    setAttempt((value) => value + 1);
  };

  const retry = () => {
    setError(null);
    setList(null);
    setAttempt((value) => value + 1);
  };
  const usingPublicOpening = credentials === 'include' && list === opening;
  const checkingReader =
    usingPublicOpening && profileId !== null && error === null;
  const reader = usingPublicOpening
    ? 'unchecked'
    : (list?.reader ?? 'anonymous');
  const owner = reader === 'owner' && ownerConfirmed;
  const unfilteredTotal =
    list?.total ?? list?.numbers?.total ?? list?.filteredTotal ?? 0;
  const hasNotes = !!list && unfilteredTotal > 0;
  const showing =
    list &&
    t('showing', { shown: list.notes.length, total: list.filteredTotal });
  let emptyTitle = 'emptyTitle';
  if (owner) emptyTitle = hasNotes ? 'noMatches' : 'ownerEmptyTitle';
  const sharingCounts = owner ? list?.sharingCounts : null;
  const olderParams = new URLSearchParams(
    owner ? notesSharingQuery(selection) : '',
  );
  if (list) olderParams.set('page', String(list.loadedPages + 1));
  const olderHref = olderParams.size ? `${path}?${olderParams}` : path;
  return (
    <div
      className={cx(
        'gap-space-5 grid min-w-0',
        error !== 'initial' &&
          list &&
          hasNotes &&
          'wide:gap-x-space-7 lg:grid-cols-[minmax(0,1fr)_300px]',
        !list &&
          profileId !== null &&
          error === null &&
          'wide:grid-cols-[minmax(0,1fr)_300px] wide:gap-x-space-7',
      )}
    >
      <section
        ref={root}
        tabIndex={-1}
        aria-label={t('heading')}
        className="space-y-space-4 min-w-0"
      >
        <NoteDeletedBanner note={ownerConfirmed ? deleted : null} />
        <p className="type-body-small text-text-secondary">{t('source')}</p>
        <div className="space-y-space-2">
          <div className="gap-space-3 flex flex-wrap items-center justify-between">
            {showing && error !== 'initial' && (
              <p className="type-label tabular-nums">{showing}</p>
            )}
            {owner && (
              <Link href={PATHS.newNote} className={olderControl}>
                {t('write')}
              </Link>
            )}
          </div>
          {sharingCounts && (
            <div className="space-y-space-2">
              <p className="type-label">{t('show')}</p>
              <div className="gap-space-2 flex flex-wrap">
                {notesSharing.map((value) => (
                  <Toggle
                    key={value}
                    pressed={selection.includes(value)}
                    onPressedChange={(pressed) =>
                      onSelection(
                        notesSharing.filter((item) =>
                          item === value ? pressed : selection.includes(item),
                        ),
                      )
                    }
                    className={cx(
                      olderControl,
                      'data-pressed:bg-action-primary data-pressed:text-action-on-primary',
                    )}
                  >
                    {t('chip', {
                      label: t(sharingLabels[value]),
                      count: sharingCounts[value],
                    })}
                  </Toggle>
                ))}
              </div>
            </div>
          )}
          {!checkingReader && (
            <p className="type-body-small text-text-secondary">{t(reader)}</p>
          )}
          {reader === 'anonymous' && (
            <Button onClick={() => requestSignIn()} className={olderControl}>
              {t('signIn')}
            </Button>
          )}
        </div>
        {reader === 'unchecked' && error === null && (
          <Button onClick={retry} className={olderControl}>
            {t('tryAgain')}
          </Button>
        )}
        {error === 'initial' ? (
          <div className="border-border-subtle bg-surface-raised rounded-large space-y-space-4 p-space-5 max-w-180 border">
            <h3 className="type-title-sm">{t('loadFailed')}</h3>
            <p className="type-body-small text-text-secondary">
              {t('loadReason')}
            </p>
            <Button onClick={retry} className={olderControl}>
              {t('tryAgain')}
            </Button>
          </div>
        ) : null}
        {!list && profileId !== null && error === null ? (
          <LoadingPlaceholder label={t('loading')}>
            <div className="wide:grid wide:grid-cols-2 wide:gap-space-5 wide:space-y-0 space-y-space-4">
              {Array.from({ length: 6 }, (_, index) => (
                <div
                  key={index}
                  className={index > 2 ? 'wide:block hidden' : undefined}
                >
                  <NoteCardPlaceholder />
                </div>
              ))}
            </div>
          </LoadingPlaceholder>
        ) : null}
        {error !== 'initial' &&
          ((list && list.notes.length === 0) ||
            (!list && profileId === null)) && (
            <div className="border-border-subtle bg-surface-raised rounded-large space-y-space-3 p-space-5 max-w-180 border">
              <h3 className="type-title-sm">{t(emptyTitle)}</h3>
              {(!owner || !hasNotes) && (
                <p className="type-body-small text-text-secondary wrap-anywhere">
                  {t(owner ? 'ownerEmptyBody' : 'emptyBody', { name: author })}
                </p>
              )}
            </div>
          )}
        {error !== 'initial' && list && list.notes.length > 0 && (
          <NoteList
            entries={list.notes.map((note) => ({
              note,
              author,
              href: `${path}/${note.id}`,
            }))}
            loadingOlder={older}
            ownerDrepId={owner ? drepId : undefined}
            onRead={rememberPosition}
            onDeleted={noteDeleted}
            fallbackFocus={() =>
              root.current?.querySelector<HTMLElement>('a,button') ??
              root.current
            }
          />
        )}
        {list?.nextCursor && (
          <div className="type-body-small gap-space-3 flex flex-wrap items-center">
            <span className="text-text-secondary tabular-nums">{showing}</span>
            <Link
              href={olderHref}
              prefetch={false}
              onClick={loadOlder}
              aria-disabled={older || checkingReader || undefined}
              className={cx(olderControl, focusRing)}
            >
              {t(older ? 'loadingOlder' : 'older')}
            </Link>
          </div>
        )}
        {error === 'older' && (
          <p className="type-body-small">{t('olderFailed')}</p>
        )}
        <output className="sr-only" aria-live="polite">
          {added && t('added', { count: added.count })}
        </output>
      </section>
      {error !== 'initial' && hasNotes && list && (
        <NotesSideColumn numbers={list.numbers} owner={owner} />
      )}
    </div>
  );
}
