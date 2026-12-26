'use client';

import { useEffect } from 'react';
import { useShowPage, type ShowPage } from '@/hooks/useShowPage';
import { findWebMcp, type WebMcp } from '@/lib/webMcp';

async function switchedOn(): Promise<boolean> {
  const response = await fetch('/api/agent-tools', {
    cache: 'no-store',
    credentials: 'omit',
    signal: AbortSignal.timeout(5_000),
  });
  if (!response.ok) throw new Error(`the setting answered ${response.status}`);
  return (await response.json()).enabled === true;
}

async function offerTools(
  webMcp: WebMcp,
  site: { locale: string; showPage: ShowPage },
  registration: AbortController,
) {
  if (!(await switchedOn()) || registration.signal.aborted) return;
  const { registerAgentTools } = await import('@/lib/browserAgentTools');
  await registerAgentTools(webMcp, site, registration);
}

/**
 * Offers the agent tools to a browser that has WebMCP, while the `agent-tools`
 * setting is on. The setting is read and the catalogue loaded only there, so
 * other visitors download nothing extra.
 */
export function BrowserAgentTools({ locale }: { locale: string }) {
  const showPage = useShowPage();
  useEffect(() => {
    const webMcp = findWebMcp();
    if (!webMcp) return;
    const registration = new AbortController();
    const registered = offerTools(
      webMcp,
      { locale, showPage },
      registration,
    ).catch((error) =>
      console.error('Agent tools were not registered:', error),
    );
    webMcp.host.waitForToolsUntil?.(registered);
    return () => registration.abort();
  }, [locale, showPage]);

  return null;
}
