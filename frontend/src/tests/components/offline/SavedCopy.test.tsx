import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { OfflineCopy } from '@/components/offline/OfflineCopy';
import { OnlineButton, OnlinePart } from '@/components/offline/OnlineOnly';
import { SavedCopyNotice } from '@/components/offline/SavedCopyNotice';
import { locales, type Locale } from '@/constants/locales';
import { resetSavedView, savedViewChanged } from '@/lib/offline/savedView';

const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ refresh }),
}));

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const now = Date.UTC(2026, 11, 1, 12);
const root = document.documentElement;
const messages = Object.fromEntries(
  await Promise.all(
    locales.variants.map(async (locale) => [
      locale,
      (await import(`../../../../messages/${locale}.json`)).default,
    ]),
  ),
);

/** What the worker writes on a page it opens from the device. */
function savedPage(age: number, kind = 'figures', deadline?: number) {
  root.dataset.savedAt = String(now - age);
  root.dataset.savedKind = kind;
  if (deadline) root.dataset.savedDeadline = String(deadline);
  resetSavedView();
}
function show(children: ReactNode, locale: Locale = 'en') {
  render(
    <NextIntlClientProvider
      locale={locale}
      messages={messages[locale]}
      timeZone="UTC"
    >
      <QueryClientProvider client={new QueryClient()}>
        <SavedCopyNotice />
        {children}
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}
const label = () => document.querySelector('[data-saved-copy]')?.textContent;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now });
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError()));
  refresh.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  for (const name of ['savedAt', 'savedKind', 'savedDeadline', 'savedOld'])
    delete root.dataset[name];
  resetSavedView();
});

test('says nothing on a page from the network', () => {
  show(<OfflineCopy />);
  expect(label()).toBeUndefined();
});

const cells = [
  ['current, recent', HOUR, 'figures', false, []],
  ['current, old figures', 2 * DAY, 'figures', false, ['savedHidden']],
  ['current, old text', 8 * DAY, 'text', false, ['savedOld']],
  ['current, old learn page', 31 * DAY, 'learn', false, ['savedOld']],
  ['stale, recent', HOUR, 'figures', true, ['savedStale']],
  ['stale, old text', 8 * DAY, 'text', true, ['savedOld', 'savedStale']],
  [
    'stale, old figures',
    2 * DAY,
    'figures',
    true,
    ['savedHidden', 'savedStale'],
  ],
  [
    'the clock was changed',
    -HOUR,
    'figures',
    false,
    ['savedOld', 'savedHidden'],
  ],
] as const;
test.each(
  locales.variants.flatMap((locale) =>
    cells.map((cell) => [locale, ...cell] as const),
  ),
)('%s: %s', (locale, _, age, kind, stale, lines) => {
  savedPage(age, kind);
  show(<OfflineCopy stale={stale} />, locale);
  const copy = messages[locale].appNotices;
  const time = new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(now - age);
  expect(label()).toContain(copy.savedTitle.replace('{time}', time));
  for (const line of ['savedOld', 'savedHidden', 'savedStale'] as const)
    expect(label()!.includes(copy[line]), line).toBe(
      (lines as readonly string[]).includes(line),
    );
});

test('hides the figures of an open page when the vote closes', () => {
  savedPage(HOUR, 'figures', now + HOUR);
  show(<OfflineCopy />);
  expect(root).not.toHaveAttribute('data-saved-old');
  vi.setSystemTime(now + HOUR);
  act(savedViewChanged);
  expect(root).toHaveAttribute('data-saved-old');
  expect(label()).toContain(messages.en.appNotices.savedHidden);
});

test('goes away only when the page was read again', async () => {
  savedPage(HOUR);
  const network = vi.fn().mockRejectedValue(new TypeError());
  vi.stubGlobal('fetch', network);
  show(
    <>
      <OfflineCopy />
      <OnlineButton>Vote</OnlineButton>
    </>,
  );
  const vote = () => screen.getByRole('button', { name: 'Vote' });
  await waitFor(() => expect(network).toHaveBeenCalled());
  expect(vote()).toBeDisabled();
  expect(vote()).toHaveAccessibleDescription('Needs a connection');

  // Asked for, and the site cannot be reached.
  const update = screen.getByRole('button', { name: 'Update' });
  await waitFor(() => expect(update).toBeEnabled());
  fireEvent.click(update);
  expect(await screen.findByText(/Still no connection/)).toBeVisible();
  expect(refresh).not.toHaveBeenCalled();
  expect(vote()).toBeDisabled();

  network.mockResolvedValue({ ok: true });
  act(() => void window.dispatchEvent(new Event('online')));
  await waitFor(() => expect(label()).toBeUndefined());
  expect(refresh).toHaveBeenCalledOnce();
  expect(vote()).toBeEnabled();
  expect(screen.queryByText('Needs a connection')).toBeNull();
});

test('a connection that never answers does not hold the Update button', async () => {
  savedPage(HOUR);
  const limit = new AbortController();
  vi.spyOn(AbortSignal, 'timeout').mockReturnValue(limit.signal);
  vi.stubGlobal(
    'fetch',
    vi.fn(
      (_: string, init: RequestInit) =>
        new Promise((_resolve, reject) =>
          init.signal?.addEventListener('abort', () => reject(new Error())),
        ),
    ),
  );
  show(<OfflineCopy />);
  const update = screen.getByRole('button', { name: 'Update' });
  await waitFor(() => expect(update).toBeDisabled());
  act(() => limit.abort());
  await waitFor(() => expect(update).toBeEnabled());
});

test('a button that sends follows the connection on a page from the network', () => {
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  show(<OnlineButton>Vote</OnlineButton>);
  expect(screen.getByRole('button', { name: 'Vote' })).toBeDisabled();
  online.mockReturnValue(true);
  act(() => window.dispatchEvent(new Event('online')) && undefined);
  expect(screen.getByRole('button', { name: 'Vote' })).toBeEnabled();
});

test('a part that is never saved says so instead of looking empty', () => {
  savedPage(HOUR);
  show(
    <OnlinePart title="Comments">
      <p>No comments</p>
    </OnlinePart>,
  );
  expect(screen.getByRole('heading', { name: 'Comments' })).toBeVisible();
  expect(screen.getByText('Needs a connection')).toBeVisible();
  expect(screen.queryByText('No comments')).toBeNull();
});
