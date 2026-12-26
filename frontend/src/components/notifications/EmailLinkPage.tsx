'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Link as LocaleLink } from '@/navigation';
import { Button } from '@/components/ui/Button';
import { urls } from '@/constants/urls';

type Link = { action: 'confirm' | 'stop'; token: string };
type State =
  | 'loading'
  | 'ready'
  | 'pending'
  | 'failed'
  | 'invalid'
  | 'confirmed'
  | 'stopped';

function readLink(hash: string): Link | null {
  const params = new URLSearchParams(hash.slice(1));
  const action = params.get('action');
  const token = params.get('token') ?? '';
  if (action === 'confirm' && /^[0-9a-f]{64}$/.test(token))
    return { action, token };
  if (action === 'stop' && /^[0-9a-f-]{36}\.[0-9a-f]{64}$/.test(token))
    return { action, token };
  return null;
}

/** Sends the token; false when the link expired, was used or is not one of ours. */
async function apply({ action, token }: Link): Promise<boolean> {
  const base = urls.baseServerUrl.replace(/\/$/, '');
  const path = action === 'confirm' ? 'confirm' : 'unsubscribe';
  const response = await fetch(`${base}/notification-email/${path}`, {
    method: 'POST',
    credentials: 'omit',
    cache: 'no-store',
    redirect: 'error',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new Error('Notification email unavailable');
  const result = (await response.json()) as {
    confirmed?: boolean;
    unsubscribed?: boolean;
  };
  return (result.confirmed ?? result.unsubscribed) === true;
}

/**
 * Where the links in notification emails lead. Mail scanners open links, so nothing changes
 * until the person presses the button.
 */
export function EmailLinkPage() {
  const t = useTranslations('notificationMenu.emailPage');
  const [link, setLink] = useState<Link | null>(null);
  const [state, setState] = useState<State>('loading');
  const captured = useRef(false);
  const busy = useRef(false);

  useEffect(() => {
    if (captured.current) return;
    captured.current = true;
    const parsed = readLink(window.location.hash);
    // The token must not stay in the address bar or the history.
    if (window.location.hash)
      window.history.replaceState(
        window.history.state,
        '',
        window.location.pathname + window.location.search,
      );
    queueMicrotask(() => {
      setLink(parsed);
      setState(parsed ? 'ready' : 'invalid');
    });
  }, []);

  async function press() {
    if (!link || busy.current) return;
    busy.current = true;
    setState('pending');
    try {
      const done = await apply(link);
      if (!done) setState('invalid');
      else setState(link.action === 'confirm' ? 'confirmed' : 'stopped');
      setLink(null);
    } catch {
      setState('failed');
    } finally {
      busy.current = false;
    }
  }

  const finished =
    state === 'invalid' || state === 'confirmed' || state === 'stopped';
  return (
    <div className="base_container py-space-6 gap-space-4 flex max-w-2xl flex-col items-start">
      <h1 className="type-title-xl">{t('title')}</h1>
      {link && (
        <>
          <p className="type-body">
            {t(link.action === 'confirm' ? 'confirmDetail' : 'stopDetail')}
          </p>
          <Button
            type="button"
            disabled={state === 'pending'}
            aria-busy={state === 'pending' || undefined}
            onClick={() => void press()}
          >
            {t(link.action)}
          </Button>
        </>
      )}
      <p className="type-body empty:hidden" role="status">
        {finished || state === 'failed' ? t(state) : null}
      </p>
      {finished && (
        <LocaleLink
          href="/notifications/settings"
          className="type-body text-action-primary underline"
        >
          {t('settings')}
        </LocaleLink>
      )}
    </div>
  );
}
