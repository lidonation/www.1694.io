'use client';

import { useEffect, useRef } from 'react';
import { useLocale } from 'next-intl';

type TurnstileApi = {
  render: (element: HTMLElement, options: Record<string, unknown>) => string;
  remove: (id: string) => void;
};
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const source =
  'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let loading: Promise<TurnstileApi> | undefined;

function loadTurnstile() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const settle = () => {
      clearTimeout(timer);
      if (window.turnstile) return resolve(window.turnstile);
      loading = undefined;
      script.remove();
      reject(new Error('Turnstile unavailable'));
    };
    const timer = setTimeout(settle, 12_000);
    script.src = source;
    script.async = true;
    script.onload = settle;
    script.onerror = settle;
    document.head.append(script);
  });
  return loading;
}

/** Each token works once; give the component a new `key` to ask for another. */
export function Turnstile({
  siteKey,
  onToken,
  onUnavailable,
}: {
  siteKey: string;
  onToken: (token: string | null) => void;
  onUnavailable: () => void;
}) {
  const locale = useLocale();
  const box = useRef<HTMLDivElement>(null);
  const handlers = useRef({ onToken, onUnavailable });
  useEffect(() => {
    handlers.current = { onToken, onUnavailable };
  });
  useEffect(() => {
    let id: string | undefined;
    let gone = false;
    const unavailable = () => {
      if (gone) return;
      handlers.current.onToken(null);
      handlers.current.onUnavailable();
    };
    loadTurnstile()
      .then((api) => {
        const element = box.current;
        if (gone || !element) return;
        const theme = document.documentElement.dataset.theme;
        id = api.render(element, {
          sitekey: siteKey,
          // Turnstile has no Swahili.
          language: locale === 'sw' ? 'en' : locale,
          size: 'flexible',
          theme: theme === 'dark' || theme === 'light' ? theme : 'auto',
          callback: (token: string) => handlers.current.onToken(token),
          'expired-callback': () => handlers.current.onToken(null),
          'error-callback': () => {
            unavailable();
            return true;
          },
        });
      })
      .catch(unavailable);
    return () => {
      gone = true;
      handlers.current.onToken(null);
      if (id !== undefined) window.turnstile?.remove(id);
    };
  }, [siteKey, locale]);
  return <div ref={box} data-turnstile className="min-h-16" />;
}
