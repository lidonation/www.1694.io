'use client';

import { PlaceholderPanel } from '@/components/ui/ShapedLoader';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
} from 'react';
import { flushSync } from 'react-dom';
import { useTranslations } from 'next-intl';
import { Button } from '@ui-sdk/react/button';
import { useAuth } from '@/context/authContext';
import { endSession, sessionGeneration } from '@/auth/sessionState';
import { useProfileOwnership } from '@/hooks/useProfileOwnership';
import { Link } from '@/navigation';
import { PATHS } from '@/constants/paths';
import { cx, focusRing, outlinedControl } from '@/components/ui/classes';
import {
  LoadingPlaceholder,
  Skeleton,
} from '@/components/ui/LoadingPlaceholder';
import { readGlobalNotesPage } from '@/services/requests/readGlobalNotesPage';
import type { ReadableGlobalNotes } from '@/services/requests/globalNotes.contract';
import { getAuthSession } from '@/services/requests/authSession';
import { CONFIGURED_NETWORK } from '@/constants/urls';
import { readNotesPage } from '@/services/requests/getProfileNotes';
import { loadGlobalNotes } from '@/services/requests/loadGlobalNotes';
import type { GlobalNotesList } from '@/services/requests/globalNotes.contract';
import { isPlainClick } from '@/lib/directoryReturn';
import {
  readGlobalNotesPosition,
  rememberGlobalNotesPosition,
  globalNotesDetailHref,
} from '@/lib/globalNotesNavigation';
import { sectionTrail } from '@/lib/pageTrails';
import { NoteListCard } from './NoteListCard';

const control = cx(
  'type-label rounded-pill inline-flex min-h-11 items-center justify-center px-space-4',
  outlinedControl,
);

export function GlobalNotesContent({
  list,
  failed,
  signedIn,
  ownerConfirmed,
  onRetry,
  onSignIn,
  paging,
}: {
  list: ReadableGlobalNotes | null;
  failed: boolean;
  signedIn: boolean;
  ownerConfirmed: boolean;
  onRetry: () => void;
  onSignIn: () => void;
  paging?: {
    page: number;
    network: string;
    href: string;
    previousHref: string;
    busy: boolean;
    failed: boolean;
    added: number;
    onOlder: (event: MouseEvent<HTMLAnchorElement>) => void;
    onNavigate: (event: MouseEvent<HTMLDivElement>) => void;
  };
}) {
  const t = useTranslations('globalNotes');
  const ui = useTranslations('ui');
  const [home, current] = sectionTrail(t('home'), t('title'));
  const renderContent = () => {
    if (failed)
      return (
        <section
          className="border-border-subtle bg-surface-raised rounded-large gap-space-4 p-space-5 flex max-w-[720px] flex-col items-start border"
          aria-labelledby="global-notes-error"
        >
          <h2 id="global-notes-error" className="type-title-sm">
            {t('error')}
          </h2>
          <Button className={control} onClick={onRetry}>
            {t('retry')}
          </Button>
        </section>
      );
    if (!list)
      return (
        <LoadingPlaceholder label={t('loading')}>
          <Skeleton className="h-5 w-40" />
          <div className="gap-space-5 wide:grid-cols-2 grid grid-cols-1">
            {['first', 'second', 'third'].map((slot) => (
              <PlaceholderPanel key={slot} className="min-h-48" />
            ))}
          </div>
        </LoadingPlaceholder>
      );
    if (list.notes.length === 0)
      return (
        <section className="border-border-subtle bg-surface-raised rounded-large space-y-space-3 p-space-5 max-w-[720px] border">
          <h2 className="type-title-sm">{t('emptyTitle')}</h2>
          <p className="type-body text-text-secondary">{t('emptyBody')}</p>
        </section>
      );
    return (
      <>
        <h2 className="sr-only">{t('list')}</h2>
        <p className="type-body-small text-text-secondary" role="status">
          {t('showing', { shown: list.notes.length, total: list.total })}
        </p>
        <ol
          data-content-reveal
          role="list"
          className="gap-space-5 wide:grid-cols-2 grid list-none grid-cols-1"
        >
          {list.notes.map((note) => {
            const id = note.author.voterId;
            const authorPath = `/dreps/${encodeURIComponent(id)}/notes`;
            return (
              <li key={note.id} className="min-w-0">
                <NoteListCard
                  note={{ ...note, createdAt: note.publishedAt }}
                  href={
                    paging
                      ? globalNotesDetailHref(
                          `${authorPath}/${note.id}`,
                          paging.page,
                          paging.network,
                        )
                      : `${authorPath}/${note.id}`
                  }
                  authorIdentity={{
                    name: note.author.displayName.trim(),
                    id,
                    href: paging?.network
                      ? `${authorPath}?${new URLSearchParams({ network: paging.network })}`
                      : authorPath,
                  }}
                />
              </li>
            );
          })}
        </ol>
      </>
    );
  };
  return (
    <div
      data-global-notes
      onClickCapture={paging?.onNavigate}
      className="text-text-primary py-space-6 gap-space-5 flex min-w-0 flex-col"
    >
      <nav aria-label={t('breadcrumb')} className="tablet:block hidden">
        <ol className="type-body-small gap-space-2 flex flex-wrap items-center">
          <li>
            <Link
              href={home.href ?? '/'}
              className={cx('text-action-primary hover:underline', focusRing)}
            >
              {home.label}
            </Link>
          </li>
          <li aria-hidden="true">›</li>
          <li aria-current="page">{current.label}</li>
        </ol>
      </nav>
      <div className="gap-space-5 wide:max-w-[1092px] mx-auto flex w-full max-w-[852px] min-w-0 flex-col">
        <header className="gap-space-3 flex min-w-0 flex-col items-start">
          <h1 className="type-title-xl">{t('title')}</h1>
          <p className="type-body-large text-text-secondary">{t('lead')}</p>
          <p className="type-body text-text-secondary">
            {t(signedIn ? 'signedIn' : 'anonymous')}
          </p>
          {!signedIn && (
            <Button className={control} onClick={onSignIn}>
              {t('signIn')}
            </Button>
          )}
          {signedIn && ownerConfirmed && (
            <Link href={PATHS.newNote} className={control}>
              {t('write')}
            </Link>
          )}
          {signedIn && list?.delegationCheckFailed && (
            <p role="status" className="type-body text-text-secondary">
              {t('unchecked')}
            </p>
          )}
        </header>
        {renderContent()}
        {list && paging && list.hasMore && (
          <Link
            href={paging.href}
            rel="next"
            prefetch={false}
            scroll={false}
            onClick={paging.onOlder}
            aria-disabled={paging.busy || undefined}
            className={cx(control, focusRing, 'self-start')}
          >
            {t(paging.busy ? 'loadingOlder' : 'older')}
          </Link>
        )}
        {list && paging && paging.page > 1 && (
          <Link
            href={paging.previousHref}
            rel="prev"
            prefetch={false}
            className={cx(
              'type-body-small text-action-primary self-start underline',
              focusRing,
            )}
          >
            {ui('previous')}
          </Link>
        )}
        {paging?.failed && (
          <p role="alert" className="type-body-small">
            {t('olderFailed')}
          </p>
        )}
        {paging && (
          <p role="status" aria-atomic="true" className="sr-only">
            {paging.added ? t('added', { count: paging.added }) : ''}
          </p>
        )}
      </div>
    </div>
  );
}

type Opening = ReadableGlobalNotes & { loadedPages?: number };
export default function NotesPage({
  opening,
  requestedPage = 1,
  requestedNetwork = '',
}: {
  opening: Opening | null;
  requestedPage?: number;
  requestedNetwork?: string;
}) {
  const { isAuthenticated, isAuthenticating, accountInfo } = useAuth();
  const generation = sessionGeneration();
  const signedIn = isAuthenticated && !isAuthenticating && generation !== null;
  const ownership = useProfileOwnership(
    signedIn ? accountInfo?.dRepInfo?.dRepIdBech32 || '' : '',
  );
  const [location, setLocation] = useState({
    page: requestedPage,
    network: requestedNetwork,
  });
  useEffect(() => {
    const restore = () => {
      const query = new URLSearchParams(window.location.search);
      const values = query.getAll('page');
      setLocation({
        page: readNotesPage(values.length === 1 ? values[0] : undefined),
        network: query.get('network') || '',
      });
    };
    restore();
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, [requestedPage]);
  const identity = `${signedIn}:${generation}:${accountInfo?.stakeKeyBech32 || ''}:${accountInfo?.stakeKey || ''}:${CONFIGURED_NETWORK}:${signedIn ? ownership.state : 'anonymous'}:${location.network}`;
  return (
    <NotesReader
      key={`${identity}:${location.page}`}
      opening={opening}
      target={location.page}
      network={location.network}
      signedIn={signedIn}
      generation={generation}
      stakeKey={accountInfo?.stakeKey || ''}
      ownerConfirmed={signedIn && ownership.state === 'owner-claimed'}
    />
  );
}
function NotesReader({
  opening,
  target,
  network,
  signedIn,
  generation,
  stakeKey,
  ownerConfirmed,
}: {
  opening: Opening | null;
  target: number;
  network: string;
  signedIn: boolean;
  generation: number | null;
  stakeKey: string;
  ownerConfirmed: boolean;
}) {
  const { requestSignIn } = useAuth();
  const initial = useMemo<GlobalNotesList | null>(
    () =>
      !signedIn && opening && (opening.loadedPages ?? 1) <= target
        ? { ...opening, loadedPages: opening.loadedPages ?? 1 }
        : null,
    [signedIn, opening, target],
  );
  const [list, setList] = useState(initial);
  const [failed, setFailed] = useState(false);
  const [checking, setChecking] = useState(false);
  const [olderFailed, setOlderFailed] = useState(false);
  const [older, setOlder] = useState(false);
  const [added, setAdded] = useState<{ id: number; count: number } | null>(
    null,
  );
  const [attempt, setAttempt] = useState(0);
  const request = useRef<AbortController | null>(null);
  const busy = useRef(false);
  const mounted = useRef(false);
  const connected = useRef(false);
  const root = useRef<HTMLDivElement>(null);
  const currentPage = useRef(target);
  const restore = useRef<{ id: number; top: number } | null>(null);
  const alive = useCallback(
    (controller: AbortController) =>
      mounted.current &&
      !controller.signal.aborted &&
      request.current === controller &&
      generation === sessionGeneration(),
    [generation],
  );
  const verify = useCallback(
    async (controller: AbortController) => {
      if (!signedIn) return;
      const session = await getAuthSession();
      if (!alive(controller)) throw new Error('Reader changed');
      if (
        !stakeKey ||
        session?.stakeKey !== stakeKey ||
        Date.parse(session.expiresAt) <= Date.now() ||
        !Number.isFinite(Date.parse(session.expiresAt))
      ) {
        endSession(generation);
        throw new Error('Reader changed');
      }
    },
    [alive, signedIn, stakeKey, generation],
  );
  const read = useCallback(
    async (page: number, controller: AbortController) => {
      const signal = AbortSignal.any([
        controller.signal,
        AbortSignal.timeout(9000),
      ]);
      await verify(controller);
      const result = await readGlobalNotesPage(
        signedIn ? 'include' : 'omit',
        signal,
        page,
      );
      if (!alive(controller)) throw new Error('Reader changed');
      return result;
    },
    [alive, signedIn, verify],
  );
  useLayoutEffect(() => {
    mounted.current = true;
    if (connected.current && (signedIn || request.current?.signal.aborted)) {
      request.current?.abort();
      busy.current = false;
      queueMicrotask(() => {
        if (!mounted.current) return;
        flushSync(() => {
          setOlder(false);
          setChecking(false);
          if (signedIn) setList(null);
          setAttempt((value) => value + 1);
        });
      });
    }
    connected.current = true;
    return () => {
      mounted.current = false;
      // Strict Mode and Activity reconnect effects without discarding state.
      queueMicrotask(() => {
        if (!mounted.current) request.current?.abort();
      });
    };
  }, [signedIn]);
  useLayoutEffect(() => {
    const position = readGlobalNotesPosition();
    if (position) restore.current = position;
    const controller =
      request.current && !request.current.signal.aborted
        ? request.current
        : new AbortController();
    request.current = controller;
    const refresh = () => {
      if (!signedIn && busy.current) return;
      controller.abort();
      request.current?.abort();
      busy.current = false;
      setOlder(false);
      setAdded(null);
      if (signedIn) setList(null);
      setFailed(false);
      setAttempt((value) => value + 1);
    };
    const hide = () => {
      if (!signedIn) return;
      request.current?.abort();
      flushSync(() => setList(null));
    };
    // Only restricted (signed-in) cards need focus/visibility revalidation;
    // re-reading a public prefix would cost one request per loaded page.
    const revalidate = () => {
      if (signedIn) refresh();
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') revalidate();
      else hide();
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) refresh();
    };
    window.addEventListener('focus', revalidate);
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', onPageShow);
    document.addEventListener('visibilitychange', onVisible);
    if (
      !busy.current &&
      (attempt > 0 ||
        !initial ||
        (initial.hasMore && initial.loadedPages < target))
    ) {
      busy.current = true;
      setChecking(true);
      void loadGlobalNotes(currentPage.current, (page) =>
        read(page, controller),
      )
        .then(async (result) => {
          await verify(controller);
          if (!alive(controller)) return;
          busy.current = false;
          setChecking(false);
          setList(result);
        })
        .catch(() => {
          if (!alive(controller)) return;
          busy.current = false;
          setChecking(false);
          setList(null);
          setFailed(true);
        });
    }
    return () => {
      window.removeEventListener('focus', revalidate);
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', onPageShow);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [attempt, initial, target, read, alive, signedIn, verify]);
  useEffect(() => {
    if (added)
      root.current
        ?.querySelector<HTMLElement>(`#note-card-${added.id}`)
        ?.focus();
  }, [added]);
  useEffect(() => {
    if (!list || busy.current) return;
    const pages = new URLSearchParams(window.location.search).getAll('page');
    const expected = readNotesPage(pages.length === 1 ? pages[0] : undefined);
    if (list.hasMore && list.loadedPages < expected) return;
    const position = restore.current;
    if (!position) return;
    const frame = requestAnimationFrame(() => {
      if (!mounted.current || !window.location.pathname.endsWith(PATHS.notes))
        return;
      restore.current = null;
      root.current
        ?.querySelector<HTMLElement>(`#note-card-${position.id}`)
        ?.focus({ preventScroll: true });
      window.scrollTo({ top: position.top, behavior: 'instant' });
    });
    return () => cancelAnimationFrame(frame);
  }, [list]);
  const remember = (event: MouseEvent<HTMLDivElement>) => {
    if (!isPlainClick(event)) return;
    const anchor = (event.target as Element).closest('a');
    const card = anchor?.closest('article');
    if (!card) return;
    const id = Number(card.id.replace('note-card-', ''));
    if (Number.isSafeInteger(id))
      rememberGlobalNotesPosition({ id, top: window.scrollY });
  };
  const loadOlder = async (event: MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainClick(event) || !list) return;
    event.preventDefault();
    if (busy.current || !list.hasMore) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    busy.current = true;
    setOlder(true);
    setOlderFailed(false);
    setAdded(null);
    try {
      const page = list.loadedPages + 1;
      const next = signedIn
        ? await loadGlobalNotes(page, (n) => read(n, controller))
        : await (async () => {
            const tail = await read(page, controller);
            const ids = new Set(list.notes.map((note) => note.id));
            if (
              tail.total !== list.total ||
              tail.readerScope !== list.readerScope ||
              tail.notes.some((note) => ids.has(note.id))
            )
              return loadGlobalNotes(page, (n) => read(n, controller));
            return {
              ...tail,
              notes: [...list.notes, ...tail.notes],
              loadedPages: page,
            };
          })();
      await verify(controller);
      if (!alive(controller)) return;
      const ids = new Set(list.notes.map((note) => note.id));
      const appended = next.notes.filter((note) => !ids.has(note.id));
      setList(next);
      setAdded(
        appended.length ? { id: appended[0].id, count: appended.length } : null,
      );
      currentPage.current = next.loadedPages;
      const url = new URL(window.location.href);
      url.searchParams.delete('note');
      url.searchParams.set('page', String(next.loadedPages));
      window.history.replaceState({ ...window.history.state }, '', url);
    } catch {
      if (!alive(controller)) return;
      if (signedIn) {
        setList(null);
        setFailed(true);
      } else setOlderFailed(true);
    } finally {
      if (alive(controller)) {
        busy.current = false;
        setOlder(false);
      }
    }
  };
  const query = new URLSearchParams({
    page: String((list?.loadedPages ?? 1) + 1),
  });
  if (network) query.set('network', network);
  const previous = new URLSearchParams(query);
  previous.set('page', String(Math.max(1, (list?.loadedPages ?? 1) - 1)));
  return (
    <div ref={root}>
      <GlobalNotesContent
        list={list}
        failed={failed}
        signedIn={signedIn}
        ownerConfirmed={ownerConfirmed}
        onRetry={() => {
          setList(null);
          setFailed(false);
          setAttempt((value) => value + 1);
        }}
        onSignIn={() => requestSignIn()}
        paging={{
          page: list?.loadedPages ?? 1,
          network,
          href: `${PATHS.notes}?${query}`,
          previousHref: `${PATHS.notes}?${previous}`,
          busy: older || checking,
          failed: olderFailed,
          added: added?.count ?? 0,
          onOlder: loadOlder,
          onNavigate: remember,
        }}
      />
    </div>
  );
}
