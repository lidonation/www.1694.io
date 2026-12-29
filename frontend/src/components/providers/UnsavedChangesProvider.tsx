'use client';

import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from '@ui-sdk/react/alert-dialog';
import { useTranslations } from 'next-intl';
import { Textarea } from '@ui-sdk/react/textarea';
import { noteLeaveMessage } from '@/lib/noteDraftMessages';
import type { NoteLeaveDetails } from '@/lib/noteDraft.types';
import { cx } from '@/components/ui/classes';
import { Button } from '@/components/ui/Button';
import { watchNavigationHistory } from '@/lib/navigationHistory';
import type {
  UnsavedChangesGuard,
  UnsavedChangesRegistry,
  UnsavedWork,
} from '@/lib/unsavedChanges.types';

export const UnsavedChangesContext =
  createContext<UnsavedChangesRegistry | null>(null);

export function UnsavedChangesProvider({ children }: { children: ReactNode }) {
  const router = useContext(AppRouterContext);
  const guards = useRef(new Set<UnsavedChangesGuard>());
  const [hasGuards, setHasGuards] = useState(false);
  const editor = useRef<HTMLElement | null>(null);
  const suppressUnload = useRef(false);
  const [copyState, setCopyState] = useState<'none' | 'copied' | 'failed'>(
    'none',
  );
  const pendingRef = useRef<{
    proceed: () => void;
    work: UnsavedWork;
    noteDraft?: NoteLeaveDetails;
  } | null>(null);
  const [pending, setPending] = useState<typeof pendingRef.current>(null);
  const nt = useTranslations('noteDraft');
  const t = useTranslations('unsavedChanges');
  const blockingGuard = useCallback(
    (url?: URL) => [...guards.current].find((guard) => guard.blocks(url)),
    [],
  );
  const request = useCallback(
    (url: URL | undefined, proceed: () => void) => {
      const guard = blockingGuard(url);
      if (!guard) {
        pendingRef.current = null;
        setPending(null);
        proceed();
        return;
      }
      if (pendingRef.current) return;
      const next = {
        proceed,
        work: guard.work(),
        noteDraft: guard.noteDraft?.(),
      };
      setCopyState('none');
      pendingRef.current = next;
      setPending(next);
    },
    [blockingGuard],
  );
  const registry = useMemo<UnsavedChangesRegistry>(
    () => ({
      open(href) {
        let opened = false;
        request(new URL(href, location.href), () => {
          opened = true;
          router?.push(href);
        });
        return opened;
      },
      // A state-only handoff must confirm before initialization, even at the same URL.
      requestHandoff(initialize, href) {
        request(undefined, () => {
          initialize();
          router?.push(href);
        });
      },
      requestReload(prepare) {
        const asked = !!blockingGuard();
        request(undefined, () =>
          prepare(() => {
            // Work started since then has not been asked about.
            suppressUnload.current = asked;
            location.reload();
          }),
        );
      },
      register(guard) {
        guards.current.add(guard);
        setHasGuards(true);
        return () => {
          guards.current.delete(guard);
          setHasGuards(guards.current.size > 0);
          if (guards.current.size === 0) {
            pendingRef.current = null;
            setPending(null);
          }
        };
      },
      markSaved() {
        guards.current.forEach((guard) => guard.markSaved());
      },
    }),
    [blockingGuard, request, router],
  );
  const guardedRouter = useMemo(
    () =>
      router && {
        ...router,
        push: (...[href, options]: Parameters<typeof router.push>) =>
          request(new URL(href, location.href), () =>
            router.push(href, options),
          ),
        replace: (...[href, options]: Parameters<typeof router.replace>) =>
          request(new URL(href, location.href), () =>
            router.replace(href, options),
          ),
        refresh: () => request(undefined, () => router.refresh()),
      },
    [router, request],
  );

  useLayoutEffect(() => {
    const unwatch = watchNavigationHistory({
      blocks: (url) => !!blockingGuard(url),
      request,
    });
    if (!hasGuards) return unwatch;
    const rememberField = (event: FocusEvent) => {
      if (
        event.target instanceof HTMLElement &&
        event.target.matches('input, textarea, [contenteditable="true"]')
      )
        editor.current = event.target;
    };
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (suppressUnload.current || !blockingGuard()) return;
      event.preventDefault();
      event.returnValue = '';
    };
    const click = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      const link =
        event.target instanceof Element
          ? event.target.closest<HTMLAnchorElement>('a[href]')
          : null;
      if (
        !link ||
        link.hasAttribute('data-profile-edit') ||
        link.hasAttribute('download') ||
        (link.target && link.target !== '_self')
      )
        return;
      const url = new URL(link.href);
      if (!['http:', 'https:'].includes(url.protocol)) return;
      if (
        url.origin === location.origin &&
        url.pathname === location.pathname &&
        url.search === location.search
      )
        return;
      if (!blockingGuard(url)) return;
      event.preventDefault();
      request(url, () => {
        if (url.origin === location.origin && router)
          router.push(url.pathname + url.search + url.hash);
        else {
          suppressUnload.current = true;
          location.assign(url.href);
        }
      });
    };
    document.addEventListener('focusin', rememberField);
    document.addEventListener('click', click, true);
    window.addEventListener('beforeunload', beforeUnload);
    return () => {
      unwatch();
      document.removeEventListener('focusin', rememberField);
      document.removeEventListener('click', click, true);
      window.removeEventListener('beforeunload', beforeUnload);
    };
  }, [blockingGuard, request, router, hasGuards]);

  const finish = (leave: boolean) => {
    const next = pendingRef.current;
    pendingRef.current = null;
    setPending(null);
    if (leave) next?.proceed();
  };
  const descriptionKey =
    pending?.work === 'profile' ? 'profileDescription' : 'noteDescription';
  const noteDraft = pending?.noteDraft;
  const titleKey = noteDraft?.edit ? 'editLeaveTitle' : 'leaveTitle';
  const noteTitle = noteDraft ? nt(titleKey) : null;
  const keepKey = noteDraft?.edit ? 'keepEditing' : 'keepWriting';
  const noteKeep = noteDraft ? nt(keepKey) : null;
  return (
    <UnsavedChangesContext.Provider value={registry}>
      <AppRouterContext.Provider value={hasGuards ? guardedRouter : router}>
        {children}
        {hasGuards && (
          <AlertDialog
            open={!!pending}
            onOpenChange={(open) => {
              if (!open) finish(false);
            }}
          >
            <AlertDialogBackdrop className="bg-overlay-scrim fixed inset-0" />
            <AlertDialogContent
              finalFocus={() =>
                editor.current?.isConnected ? editor.current : null
              }
              className={cx(
                'rounded-large border-border-subtle bg-surface-raised text-text-primary p-space-5 fixed inset-0 m-auto h-fit max-h-[calc(100dvh-32px)] w-[calc(100%-32px)] max-w-120 overflow-y-auto border',
                noteDraft && 'wide:max-w-130',
              )}
            >
              <AlertDialogTitle className="type-title-sm">
                {noteTitle ?? t('title')}
              </AlertDialogTitle>
              <AlertDialogDescription className="type-body mt-space-3">
                {noteDraft
                  ? nt(noteLeaveMessage(noteDraft.edit, noteDraft.saved))
                  : t(descriptionKey)}
              </AlertDialogDescription>
              {noteDraft && !noteDraft.saved && (
                <div className="mt-space-3 space-y-space-3">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(noteDraft.copy());
                        setCopyState('copied');
                      } catch {
                        setCopyState('failed');
                      }
                    }}
                  >
                    {nt('copy')}
                  </Button>
                  {copyState !== 'none' && (
                    <p role="status">
                      {nt(copyState === 'copied' ? 'copied' : 'copyFailed')}
                    </p>
                  )}
                  {copyState === 'failed' && (
                    <Textarea
                      aria-label={nt('copyLabel')}
                      readOnly
                      value={noteDraft.copy()}
                      className="border-border-subtle p-space-3 rounded-small min-h-32 w-full border"
                    />
                  )}
                </div>
              )}
              <div className="mt-space-5 gap-space-3 flex flex-wrap">
                <AlertDialogClose
                  render={<Button>{noteKeep ?? t('keepEditing')}</Button>}
                />
                <Button
                  variant="text"
                  data-agent-confirm={t('leave')}
                  onClick={() => finish(true)}
                >
                  {t('leave')}
                </Button>
              </div>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </AppRouterContext.Provider>
    </UnsavedChangesContext.Provider>
  );
}
