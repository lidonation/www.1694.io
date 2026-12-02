'use client';

import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { useTranslations } from 'next-intl';
import {
  LoadingPlaceholder,
  Skeleton,
} from '@/components/ui/LoadingPlaceholder';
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

type Props = {
  drepId: string;
  profileId: number | null;
  author: string;
  opening: ProfileNotesList | null;
  requestedPage?: number;
};

type ReturnPosition = { id: number; top: number };
const returnKey = '__1694ProfileNotesReturn';
const olderControl = cx(
  'type-action rounded-pill inline-flex min-h-11 items-center px-4',
  outlinedControl,
);

export function NoteList({
  entries,
  onRead,
}: {
  entries: { note: ProfileNoteCard; href: string; author?: string }[];
  onRead?: (
    event: MouseEvent<HTMLAnchorElement>,
    note: ProfileNoteCard,
  ) => void;
}) {
  return (
    <ol role="list" className="list-none space-y-4">
      {entries.map(({ note, href, author }) => (
        <li key={note.id}>
          <NoteListCard
            note={note}
            href={href}
            author={author}
            onRead={onRead && ((event) => onRead(event, note))}
          />
        </li>
      ))}
    </ol>
  );
}

export function ProfileNotesTab(props: Props) {
  const { isAuthenticated } = useAuth();
  const generation = isAuthenticated ? sessionGeneration() : null;
  return (
    <NotesReader
      key={`${props.drepId}:${props.requestedPage ?? 1}:${generation ?? 'anonymous'}`}
      {...props}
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
}: Props & { credentials: 'omit' | 'include' }) {
  const t = useTranslations('profileNotes');
  const { requestSignIn } = useAuth();
  const [list, setList] = useState(opening);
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
      void loadProfileNotes(target, (cursor) =>
        getProfileNotes(profileId, cursor, credentials, signal),
      ).then(
        (loaded) => {
          if (controller.signal.aborted) return;
          busy.current = false;
          setList(loaded);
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
  }, [credentials, opening, profileId, attempt]);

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
    try {
      const next = await loadOlderProfileNotes(list, (cursor) =>
        getProfileNotes(profileId, cursor, credentials, signal),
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
      setList(next);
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
  const showing =
    list &&
    t('showing', { shown: list.notes.length, total: list.filteredTotal });
  const olderHref = list ? `${path}?page=${list.loadedPages + 1}` : path;
  return (
    <div
      className={cx(
        'grid min-w-0 gap-6',
        !error &&
          list &&
          list.filteredTotal > 0 &&
          'lg:grid-cols-[minmax(0,1fr)_300px]',
      )}
    >
      <section
        ref={root}
        aria-label={t('heading')}
        className="min-w-0 space-y-4"
      >
        <p className="type-body-small text-text-secondary">{t('source')}</p>
        <div className="space-y-2">
          {showing && <p className="type-action tabular-nums">{showing}</p>}
          {!checkingReader && (
            <p className="type-body-small text-text-secondary">{t(reader)}</p>
          )}
          {reader === 'anonymous' && (
            <Button onClick={() => requestSignIn()} className={olderControl}>
              {t('signIn')}
            </Button>
          )}
        </div>
        {reader === 'unchecked' && !checkingReader && (
          <Button onClick={retry} className={olderControl}>
            {t('tryAgain')}
          </Button>
        )}
        {error === 'initial' ? (
          <div className="border-border-subtle bg-surface-raised rounded-large max-w-180 space-y-4 border p-6">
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
            {[1, 2, 3].map((id) => (
              <div
                key={id}
                className="border-border-subtle rounded-large space-y-4 border p-6"
              >
                <Skeleton className="h-5 w-1/4" />
                <Skeleton className="h-8 w-3/4" />
                <Skeleton className="h-20 w-full" />
              </div>
            ))}
          </LoadingPlaceholder>
        ) : null}
        {error !== 'initial' &&
          ((list && list.notes.length === 0) ||
            (!list && profileId === null)) && (
            <div className="border-border-subtle bg-surface-raised rounded-large max-w-180 space-y-3 border p-6">
              <h3 className="type-title-sm">{t('emptyTitle')}</h3>
              <p className="type-body-small text-text-secondary wrap-anywhere">
                {t('emptyBody', { name: author })}
              </p>
            </div>
          )}
        {error !== 'initial' && list && list.notes.length > 0 && (
          <NoteList
            entries={list.notes.map((note) => ({
              note,
              author,
              href: `${path}/${note.id}`,
            }))}
            onRead={rememberPosition}
          />
        )}
        {list?.nextCursor && (
          <div className="type-body-small flex flex-wrap items-center gap-3">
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
      {error !== 'initial' && list && list.filteredTotal > 0 && (
        <NotesSideColumn numbers={list.numbers} />
      )}
    </div>
  );
}
