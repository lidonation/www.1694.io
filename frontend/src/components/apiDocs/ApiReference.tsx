'use client';

import { useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { EndpointFilter } from './EndpointFilter';
import type { Host } from './mountScalar';
import { type ApiSpec, readerSpec } from './spec';
import { TryIt } from './TryIt';

type State = 'loading' | 'ready' | 'failed';

/**
 * The endpoints, read from the API at `base` and shown by Scalar. The
 * introduction comes with the page and moves into the reference once it is there.
 */
export function ApiReference({
  base,
  introduction,
}: {
  base: string;
  introduction: ReactNode;
}) {
  const t = useTranslations('apiDocsPage.reference');
  const container = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<State>('loading');
  const [attempt, setAttempt] = useState(0);
  const [hosts, setHosts] = useState<Host[]>([]);

  useEffect(() => {
    const abort = new AbortController();
    let unmount: (() => void) | undefined;
    const load = async () => {
      // Scalar is large, so only this page loads it, and only when it is needed.
      const [answer, { mountScalar }] = await Promise.all([
        fetch(`${base}/v1/openapi.json`, {
          credentials: 'omit',
          signal: abort.signal,
        }),
        import('./mountScalar'),
      ]);
      if (!answer.ok) throw new Error(`HTTP ${answer.status}`);
      const spec = (await answer.json()) as ApiSpec;
      if (abort.signal.aborted || !container.current) return;
      unmount = mountScalar(container.current, {
        spec: readerSpec(spec, base),
        onHosts: setHosts,
      });
      setState('ready');
    };
    load().catch(() => {
      if (!abort.signal.aborted) setState('failed');
    });
    return () => {
      abort.abort();
      unmount?.();
    };
  }, [attempt, base]);

  const partFor = (host: Host) => {
    if (host.part === 'tryIt')
      return <TryIt base={base} target={host.target} />;
    return host.part === 'filter' ? <EndpointFilter /> : introduction;
  };

  const introductionHost = hosts.find(({ part }) => part === 'introduction');
  return (
    <>
      {!introductionHost && (
        <div className="lg:ps-[var(--api-list-width)]">
          {introduction}
          <div className="px-space-5 pb-space-8 lg:px-space-7">
            {state === 'failed' ? (
              <div className="gap-space-4 flex flex-col items-start">
                <Alert kind="danger" title={t('failed.title')}>
                  {t('failed.body')}
                </Alert>
                <Button
                  onClick={() => {
                    setState('loading');
                    setAttempt((count) => count + 1);
                  }}
                >
                  {t('failed.retry')}
                </Button>
              </div>
            ) : (
              <p role="status" className="text-text-secondary">
                {t('loading')}
              </p>
            )}
          </div>
        </div>
      )}
      {/* Its text comes from the API's own document, which is in English. */}
      <div ref={container} lang="en" />
      {hosts.map((host) =>
        createPortal(partFor(host), host.element, String(host.id)),
      )}
    </>
  );
}
