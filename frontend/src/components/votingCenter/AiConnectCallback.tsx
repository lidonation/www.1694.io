'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { cx, focusRing } from '@/components/ui/classes';
import { finishAiConnect, type AiConnectResult } from '@/lib/aiAssist/connect';
import type { AiProviderId } from '@/services/requests/aiAssist';

export function AiConnectCallback({ provider }: { provider: AiProviderId }) {
  const t = useTranslations('votingCenter.assist.callback');
  const [result, setResult] = useState<AiConnectResult | null>(null);
  const started = useRef(false);
  useEffect(() => {
    // The code is single use; React's development double effect must not spend it twice.
    if (started.current) return;
    started.current = true;
    const params = new URLSearchParams(window.location.search);
    window.history.replaceState(null, '', window.location.pathname);
    void finishAiConnect(provider, params).then((next) => {
      setResult(next);
      if (next.status !== 'connected') return;
      // The provider's pages may cut the popup's link to its opener; then close() is ignored.
      window.close();
      window.setTimeout(() => window.location.replace(next.returnTo), 300);
    });
  }, [provider]);

  return (
    <main className="gap-space-4 px-space-5 py-space-7 mx-auto flex max-w-140 flex-col">
      <h1 className="type-title-lg">{t('title')}</h1>
      <p role="status">{t(result?.status ?? 'working')}</p>
      {result && result.status !== 'connected' && result.returnTo && (
        <div>
          <a
            href={result.returnTo}
            className={cx(
              'type-label rounded-small text-action-primary underline underline-offset-4',
              focusRing,
            )}
          >
            {t('back')}
          </a>
        </div>
      )}
    </main>
  );
}
