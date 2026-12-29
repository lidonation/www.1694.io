'use client';

import { useEffect, useEffectEvent, useState, useTransition } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { Container } from '@/components/layout/Container';
import { Button } from '@/components/ui/Button';
import {
  pageFresh,
  savedViewChanged,
  useSavedView,
  type SavedView,
} from '@/lib/offline/savedView';
import { savePage, tidySavedPages } from '@/lib/offline/visit';

const REACH_MS = 10_000;

/** Says that a page came from the device, and when it was saved (#897). */
export function SavedCopyNotice() {
  const saved = useSavedView();
  const path = usePathname();
  useEffect(tidySavedPages, []);
  useEffect(savedViewChanged, [path]);
  return (
    // Always present, so screen readers announce what appears in it.
    <div role="status" data-saved-copy={saved ? '' : undefined}>
      {saved && <Label saved={saved} />}
    </div>
  );
}

function Label({ saved }: { saved: SavedView }) {
  const t = useTranslations('appNotices');
  const locale = useLocale();
  const router = useRouter();
  const client = useQueryClient();
  const [state, setState] = useState<'idle' | 'updating' | 'failed'>('idle');
  const [asked, setAsked] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  // A refresh that fails loads the document instead, so one that ends here
  // brought the page from the network.
  useEffect(() => {
    if (!asked || refreshing) return;
    pageFresh();
    savePage(location.pathname + location.search);
  }, [asked, refreshing]);

  // The site is tried first, because a failed refresh would reload the page.
  const update = async (byHand: boolean) => {
    if (state === 'updating') return;
    setState('updating');
    const reached = await fetch('/icons/1694-192.png', {
      method: 'HEAD',
      cache: 'no-store',
      // A weak connection may never answer, and the button waits for this.
      signal: AbortSignal.timeout(REACH_MS),
    }).then(
      ({ ok }) => ok,
      () => false,
    );
    if (reached) {
      startRefresh(() => {
        router.refresh();
        setAsked(true);
      });
      await client.refetchQueries({ type: 'active' });
    }
    setState(reached || !byHand ? 'idle' : 'failed');
  };
  useEffect(() => {
    // An open page grows old too.
    const timer = setInterval(savedViewChanged, 60_000);
    return () => clearInterval(timer);
  }, []);

  const tryQuietly = useEffectEvent(() => void update(false));
  useEffect(() => {
    // Also at once: the site may be back, or the page may have been left and
    // opened again.
    const listen = () => tryQuietly();
    const now = navigator.onLine ? setTimeout(listen) : undefined;
    window.addEventListener('online', listen);
    return () => {
      clearTimeout(now);
      window.removeEventListener('online', listen);
    };
  }, []);

  // The reader's own time zone: this is their device, not a chain event.
  const time = new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(saved.savedAt);
  return (
    <div className="border-status-warning bg-status-warning-bg text-text-primary border-b">
      <Container className="type-body-small py-space-3 gap-space-3 flex flex-wrap items-center justify-between">
        <div className="min-w-0 flex-1 basis-64">
          <p className="font-semibold">{t('savedTitle', { time })}</p>
          <p>
            {[
              t('savedBody'),
              saved.old && t('savedOld'),
              saved.hidden && t('savedHidden'),
              saved.stale && t('savedStale'),
              state === 'failed' && t('savedUpdateFailed'),
            ]
              .filter(Boolean)
              .join(' ')}
          </p>
        </div>
        <Button
          variant="secondary"
          disabled={state === 'updating'}
          onClick={() => void update(true)}
        >
          {t('savedUpdate')}
        </Button>
      </Container>
    </div>
  );
}
