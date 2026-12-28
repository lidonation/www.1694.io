import { act, render, screen } from '@testing-library/react';
import {
  notifyManager,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import { flushSync } from 'react-dom';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { useTheme as useMuiTheme } from '@mui/material/styles';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, expect, test, vi } from 'vitest';
import { AppThemeProvider } from '@/components/providers/AppThemeProvider';
import {
  GlobalNotificationsProvider,
  useGlobalNotifications,
} from '@/context/globalNotificationContext';
import {
  SiteDisplayProvider,
  useSiteDisplay,
} from '@/components/layout/SiteDisplay';
import { emptySiteDisplay } from '@/lib/siteDisplay';

afterEach(() => {
  vi.unstubAllGlobals();
  notifyManager.setScheduler((notify) => setTimeout(notify, 0));
  notifyManager.setNotifyFunction((notify) => notify());
});

// A context change right after the root hydrates makes React hydrate every
// Suspense boundary below it at once, which blocks input on slow phones.
test('root providers keep their context through the first client render', async () => {
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  const renders = vi.fn();
  function Consumer() {
    renders(useMuiTheme(), useGlobalNotifications());
    return null;
  }
  const tree = (
    <GlobalNotificationsProvider>
      <AppThemeProvider>
        <Consumer />
      </AppThemeProvider>
    </GlobalNotificationsProvider>
  );
  const container = document.createElement('div');
  container.innerHTML = renderToString(tree);
  renders.mockClear();
  const root = await act(async () => hydrateRoot(container, tree));
  expect(renders).toHaveBeenCalledTimes(1);
  await act(async () => root.unmount());
});

test('the site display answer reaches the page without an urgent context change', async () => {
  let answer!: (response: Response) => void;
  vi.stubGlobal(
    'fetch',
    vi.fn(() => new Promise<Response>((resolve) => (answer = resolve))),
  );
  // Query updates run inside flushSync, which finishes urgent work and leaves
  // deferred work for later.
  const seen: string[] = [];
  notifyManager.setNotifyFunction((notify) => {
    flushSync(notify);
    seen.push(document.body.textContent ?? '');
  });
  function Consumer() {
    return (
      <p>{useSiteDisplay() === emptySiteDisplay ? 'waiting' : 'answered'}</p>
    );
  }
  render(
    <NextIntlClientProvider locale="en" messages={{}}>
      <QueryClientProvider client={new QueryClient()}>
        <SiteDisplayProvider>
          <Consumer />
        </SiteDisplayProvider>
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
  answer(Response.json({ ...emptySiteDisplay, footerLinks: {} }));
  expect(await screen.findByText('answered')).toBeInTheDocument();
  expect(seen.length).toBeGreaterThan(0);
  expect(new Set(seen)).toEqual(new Set(['waiting']));
});
