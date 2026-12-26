'use client';

import { useEffect } from 'react';
import { findWebMcp } from '@/lib/webMcp';

/**
 * Offers the agent tools to a browser that has WebMCP. The catalogue is loaded
 * only there, so other visitors download nothing extra.
 */
export function BrowserAgentTools({ locale }: { locale: string }) {
  useEffect(() => {
    const webMcp = findWebMcp();
    if (!webMcp) return;
    const registration = new AbortController();
    const registered = import('@/lib/browserAgentTools')
      .then(({ registerAgentTools }) =>
        registerAgentTools(webMcp, locale, registration),
      )
      .catch((error) =>
        console.error('Agent tools were not registered:', error),
      );
    webMcp.host.waitForToolsUntil?.(registered);
    return () => registration.abort();
  }, [locale]);

  return null;
}
