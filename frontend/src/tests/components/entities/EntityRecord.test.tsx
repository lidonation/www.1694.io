import {
  fireEvent,
  render,
  screen,
  within,
  waitFor,
} from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, expect, test, vi } from 'vitest';
import { EntityRecord } from '@/components/entities/EntityRecord';
import { EntityRecordContent } from '@/components/entities/EntityRecordContent';
import type { EntityProfile } from '@/lib/entityProfile';
import fixture from '../../../../cypress/fixtures/entity-profile.json';
import en from '../../../../messages/en.json';
import { expectNoAxeViolations } from '../ui/helpers';

vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  usePathname: () => '/en/cardano-treasury-funded-entities/kijani-labs/record',
}));
const entry = {
  id: '2',
  recordedAt: '2026-12-03T12:00:00Z',
  change: 'Name changed',
  author: 'The entity',
  reason: '  Kwa sababu <script>alert(1)</script>  ',
};
const built = {
  id: '1',
  recordedAt: '2026-12-02T12:00:00Z',
  change: 'Built from the public record',
  author: 'Public record',
};
const page = {
  data: [entry, built],
  totalItems: 2,
  totalPages: 1,
  currentPage: 1,
  itemsPerPage: 24,
};
const respond = (body: unknown) => new Response(JSON.stringify(body));
function view(
  ui = <EntityRecordContent slug="kijani-labs" />,
  gcTime?: number,
) {
  return render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: { queries: { retry: false, gcTime } },
        })
      }
    >
      <NextIntlClientProvider
        locale="en"
        messages={en}
        timeZone="UTC"
        now={new Date('2026-12-05T00:00:00Z')}
      >
        {ui}
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}
afterEach(() => vi.unstubAllGlobals());

test('full record: public head/tabs, lead, semantic table and labelled mobile entries; reason is literal and untranslated', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => respond(page)),
  );
  const { container } = view(
    <EntityRecord profile={fixture as EntityProfile} />,
  );
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  expect(
    screen.getByText(
      'What changed on this profile, when, and who changed it. Entries are never removed.',
    ),
  ).toBeVisible();
  const table = await screen.findByRole('table');
  expect(
    within(table)
      .getAllByRole('columnheader')
      .map((x) => x.textContent),
  ).toEqual(['When', 'What changed', 'By']);
  expect(within(table).getByText('3 December 2026')).toHaveAttribute(
    'dateTime',
    '2026-12-03T12:00:00.000Z',
  );
  expect(within(table).getByText(/Kwa sababu/)).toHaveAttribute(
    'translate',
    'no',
  );
  expect(within(table).getByText(/Kwa sababu/).textContent).toBe(entry.reason);
  expect(container.querySelector('script')).toBeNull();
  const cards = screen.getByRole('list', { name: 'Profile record' });
  for (const card of within(cards).getAllByRole('listitem'))
    expect([...card.querySelectorAll('dt')].map((x) => x.textContent)).toEqual([
      'When',
      'What changed',
      'By',
    ]);
  const tabs = screen.getByRole('navigation', { name: 'Entity sections' });
  expect(within(tabs).getByRole('link', { name: 'Record' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expectNoAxeViolations(container);
});
test('only the built entry means nothing changed; a single later change does not', async () => {
  const fetcher = vi.fn(async () =>
    respond({ ...page, data: [built], totalItems: 1 }),
  );
  vi.stubGlobal('fetch', fetcher);
  const { unmount } = view();
  expect(
    await screen.findByText(
      'Nothing has changed since this profile was built from the public record on 2 December 2026.',
    ),
  ).toBeVisible();
  expect(screen.queryByRole('table')).toBeNull();
  unmount();
  fetcher.mockImplementation(async () =>
    respond({ ...page, data: [entry], totalItems: 1 }),
  );
  view();
  await screen.findByRole('table');
  expect(screen.queryByText(/Nothing has changed since/)).toBeNull();
});
test('loading is not empty; failed read offers Try again then reads successfully', async () => {
  let finish: (r: Response) => void = () => {};
  const fetcher = vi.fn(
    () =>
      new Promise<Response>((resolve) => {
        finish = resolve;
      }),
  );
  vi.stubGlobal('fetch', fetcher);
  view();
  expect(screen.getByRole('status')).toHaveTextContent('Loading record');
  expect(screen.queryByText(/Nothing has changed since/)).toBeNull();
  finish(new Response('{}', { status: 503 }));
  const retry = await screen.findByRole('button', { name: 'Try again' });
  fetcher.mockImplementation(async () => respond(page));
  fireEvent.click(retry);
  expect(await screen.findByRole('table')).toHaveTextContent('Name changed');
});
test('pagination reads the requested page, never labels old rows as the new page; failure retains retry/navigation', async () => {
  const first = {
    ...page,
    data: Array.from({ length: 24 }, (_, i) => ({ ...entry, id: String(i) })),
    totalItems: 25,
    totalPages: 2,
  };
  const fetcher = vi.fn(async (_input: RequestInfo | URL) => respond(first));
  vi.stubGlobal('fetch', fetcher);
  view();
  await screen.findByRole('table');
  fetcher.mockImplementation(async () => new Response('{}', { status: 503 }));
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  await screen.findByRole('button', { name: 'Try again' });
  expect(screen.queryByRole('table')).toBeNull();
  expect(String(fetcher.mock.calls.at(-1)?.[0])).toContain(
    'page=2&pageSize=24',
  );
  fetcher.mockImplementation(async () =>
    respond({ ...first, data: [built], currentPage: 2 }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByRole('table')).toHaveTextContent(
    'Built from the public record',
  );
  expect(screen.queryByText(/Nothing has changed since/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Previous' }));
  await waitFor(() =>
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(
      25,
    ),
  );
});
test('a database timestamp with microseconds becomes a valid datetime attribute', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      respond({
        ...page,
        data: [{ ...entry, recordedAt: '2026-12-03T12:00:00.123456+00:00' }],
        totalItems: 1,
      }),
    ),
  );
  view();
  expect(
    await screen.findAllByText('3 December 2026').then(([time]) => time),
  ).toHaveAttribute('dateTime', '2026-12-03T12:00:00.123Z');
});
test('a failed later page keeps page navigation after earlier pages leave the cache', async () => {
  const first = {
    ...page,
    data: Array.from({ length: 24 }, (_, i) => ({ ...entry, id: String(i) })),
    totalItems: 49,
    totalPages: 3,
  };
  const fetcher = vi.fn(async (_input: RequestInfo | URL) => respond(first));
  vi.stubGlobal('fetch', fetcher);
  view(undefined, 0);
  await screen.findByRole('table');
  fetcher.mockImplementation(async () => respond({ ...first, currentPage: 2 }));
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  await waitFor(() =>
    expect(String(fetcher.mock.calls.at(-1)?.[0])).toContain('page=2&'),
  );
  await screen.findByRole('table');
  // Let the unobserved first page be garbage-collected.
  await new Promise((resolve) => setTimeout(resolve, 10));
  fetcher.mockImplementation(async () => new Response('{}', { status: 503 }));
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  await screen.findByRole('button', { name: 'Try again' });
  expect(screen.getByRole('button', { name: 'Previous' })).toBeEnabled();
});
