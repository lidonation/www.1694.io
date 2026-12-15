'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { urls } from '@/constants/urls';

function readLink(hash: string) {
  const params = new URLSearchParams(hash.slice(1));
  const action = params.get('action');
  const token = params.get('token');
  return (action === 'confirm' || action === 'stop') &&
    token &&
    /^[a-f0-9]{64}$/.test(token)
    ? { action, token }
    : null;
}

export function FeedbackUpdates() {
  const t = useTranslations('footer.contribution.feedback');
  const [link, setLink] = useState<ReturnType<typeof readLink>>(null);
  const [state, setState] = useState<
    | 'loading'
    | 'ready'
    | 'pending'
    | 'linkInvalid'
    | 'mailFailed'
    | 'confirmedEmail'
    | 'stoppedEmail'
  >('loading');
  const captured = useRef(false);
  const busy = useRef(false);
  useEffect(() => {
    if (captured.current) return;
    captured.current = true;
    const parsed = readLink(window.location.hash);
    if (window.location.hash)
      window.history.replaceState(
        window.history.state,
        '',
        window.location.pathname + window.location.search,
      );
    queueMicrotask(() => {
      setLink(parsed);
      setState(parsed ? 'ready' : 'linkInvalid');
    });
  }, []);

  async function apply() {
    if (!link || busy.current) return;
    busy.current = true;
    setState('pending');
    try {
      const base = urls.baseServerUrl.replace(/\/$/, '');
      const response = await fetch(
        `${base}/footer/community-feedback/mail/${link.action}`,
        {
          method: 'POST',
          credentials: 'omit',
          cache: 'no-store',
          redirect: 'error',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: link.token }),
          signal: AbortSignal.timeout(12_000),
        },
      );
      if (!response.ok) throw new Error('Feedback updates unavailable');
      const state =
        link.action === 'stop'
          ? 'stoppedEmail'
          : ((await response.json()) as { confirmed: boolean }).confirmed ===
              true
            ? 'confirmedEmail'
            : 'linkInvalid';
      setLink(null);
      setState(state);
    } catch {
      setState('mailFailed');
    } finally {
      busy.current = false;
    }
  }

  return (
    <div className="base_container py-space-6 gap-space-4 flex max-w-2xl flex-col items-start">
      <h1 className="type-title-xl">{t('updatesTitle')}</h1>
      {link &&
        (state === 'ready' ||
          state === 'pending' ||
          state === 'mailFailed') && (
          <Button
            type="button"
            disabled={state === 'pending'}
            onClick={() => void apply()}
          >
            {t(link.action === 'confirm' ? 'confirmEmail' : 'stopEmail')}
          </Button>
        )}
      <p className="type-body" role="status">
        {state === 'ready' || state === 'pending' || state === 'loading'
          ? null
          : t(state)}
      </p>
    </div>
  );
}
