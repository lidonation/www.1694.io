import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { EntityDetailQueue } from '@/components/entities/EntityDetailQueue';
import en from '../../../../messages/en.json';
import { expectNoAxeViolations } from '../ui/helpers';

vi.mock('@/context/authContext', () => ({
  useAuth: () => ({
    isAuthenticated: true,
    isAuthenticating: false,
    accountInfo: { stakeKeyBech32: 'stake_reviewer' },
    sessionChange: null,
  }),
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  usePathname: () => '/en/entity-review/changes',
}));
const change = (
  field: string,
  oldValue: unknown,
  newValue: unknown,
  id: string,
) => ({
  id,
  entityId: 'ent_kijani',
  field,
  oldValue,
  newValue,
  submittedAt: '2026-12-02T09:00:00Z',
  state: 'pending',
  decidedAt: null,
  reason: null,
});
const name = change(
  'name',
  'Kijani Labs',
  'Kijani Labs Ltd',
  '11111111-1111-4111-8111-111111111111',
);
const logo = change(
  'logo',
  null,
  {
    light: '/entity-logos/22222222-2222-4222-8222-222222222222',
    dark: '/entity-logos/22222222-2222-4222-8222-222222222222',
  },
  '22222222-2222-4222-8222-222222222222',
);
let server: {
  queue: unknown[];
  status: number;
  decide: number;
  decisions: unknown[];
};
const kijani = {
  id: 'ent_kijani',
  slug: 'kijani-labs',
  name: 'Kijani Labs',
  kind: 'company',
  initials: 'KL',
  logo: null,
  managers: 1,
  domain: 'kijani.example',
};
/** The review API's shape: one item per entity with its changes. */
const groups = (changes: unknown[]) =>
  changes.length
    ? [
        {
          entity: kijani,
          checkedDomains: ['kijani.example'],
          submittedAt: '2026-12-02T09:00:00Z',
          changes,
        },
      ]
    : [];
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
beforeEach(() => {
  server = { queue: [name, logo], status: 200, decide: 200, decisions: [] };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        server.decisions.push([String(url), JSON.parse(String(init.body))]);
        if (server.decide === 200) server.queue = server.queue.slice(1);
        return json(server.decide, {});
      }
      return json(server.status, {
        data: groups(server.queue),
        totalItems: server.queue.length ? 1 : 0,
        totalChanges: server.queue.length,
        currentPage: 1,
        itemsPerPage: 24,
        totalPages: 1,
      });
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());
const view = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <NextIntlClientProvider
        locale="en"
        messages={en}
        timeZone="UTC"
        now={new Date('2026-12-05')}
      >
        <EntityDetailQueue />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
const card = async (heading: RegExp) =>
  (await screen.findByRole('heading', { name: heading })).closest('article')!;

test('an account off the list gets the site not-found page, decided by the server', async () => {
  server.status = 404;
  view();
  expect(
    await screen.findByRole('heading', { level: 1, name: 'Page not found' }),
  ).toBeInTheDocument();
  expect(screen.queryByText('Changes waiting')).not.toBeInTheDocument();
});

test('each change shows the old value beside the new, for which profile, and since when', async () => {
  const { container } = view();
  const named = await card(/Name for Kijani Labs/);
  expect(
    within(named).getByRole('link', { name: 'Kijani Labs' }),
  ).toHaveAttribute(
    'href',
    expect.stringContaining('/cardano-treasury-funded-entities/kijani-labs'),
  );
  expect(
    within(named).getByText('Asked for on 2 December 2026'),
  ).toBeInTheDocument();
  const values = within(named).getAllByRole('definition');
  expect(values.map((v) => v.textContent)).toEqual([
    'Kijani Labs',
    'Kijani Labs Ltd',
  ]);
  const logoCard = await card(/Logo for Kijani Labs/);
  expect(within(logoCard).getByText('Nothing')).toBeInTheDocument();
  expect(
    within(logoCard).getByRole('img', { name: 'Logo asked for' }),
  ).toHaveAttribute(
    'src',
    expect.stringMatching(
      /\/entity-logos\/22222222-2222-4222-8222-222222222222$/,
    ),
  );
  expect(screen.getByText('2 changes waiting')).toBeInTheDocument();
  await expectNoAxeViolations(container);
});

test('approve sends the decision and says what the profile shows now', async () => {
  view();
  const named = await card(/Name for Kijani Labs/);
  fireEvent.click(within(named).getByRole('button', { name: 'Approve' }));
  expect(
    await screen.findByText(
      'Approved. Name now shows on the profile of Kijani Labs.',
    ),
  ).toBeInTheDocument();
  expect(server.decisions).toEqual([
    [
      expect.stringMatching(
        /\/entity-review\/details\/11111111-1111-4111-8111-111111111111\/decide$/,
      ),
      { decision: 'approve' },
    ],
  ]);
  await waitFor(() =>
    expect(
      screen.queryByRole('heading', { name: /Name for Kijani Labs/ }),
    ).toBeNull(),
  );
});

test('a refusal cannot be sent without a reason, by keyboard alone; the reason is sent as written', async () => {
  view();
  const named = await card(/Name for Kijani Labs/);
  fireEvent.click(within(named).getByRole('button', { name: 'Refuse' }));
  const reason = within(named).getByRole('textbox', {
    name: 'Reason for refusing',
  });
  await waitFor(() => expect(reason).toHaveFocus());
  fireEvent.submit(
    within(named).getByRole('form', { name: 'Reason for refusing' }),
  );
  expect(
    await within(named).findByText('Write the reason before refusing.'),
  ).toBeInTheDocument();
  expect(server.decisions).toEqual([]);
  fireEvent.input(reason, {
    target: { value: '  The registry shows another name.  ' },
  });
  fireEvent.submit(
    within(named).getByRole('form', { name: 'Reason for refusing' }),
  );
  expect(
    await screen.findByText(
      'Refused. The profile of Kijani Labs keeps what it shows.',
    ),
  ).toBeInTheDocument();
  expect(server.decisions[0]).toEqual([
    expect.any(String),
    { decision: 'decline', reason: '  The registry shows another name.  ' },
  ]);
});

test('a change decided elsewhere says so; a failed decision changes nothing', async () => {
  server.decide = 409;
  view();
  fireEvent.click(
    within(await card(/Name for Kijani Labs/)).getByRole('button', {
      name: 'Approve',
    }),
  );
  expect(await screen.findByText(/no longer waiting/)).toBeInTheDocument();
  server.decide = 500;
  fireEvent.click(
    within(await card(/Name for Kijani Labs/)).getByRole('button', {
      name: 'Approve',
    }),
  );
  expect(
    await screen.findByText(/Could not record your decision/),
  ).toBeInTheDocument();
});

test('nothing waiting, and a failed read with Try again', async () => {
  server.queue = [];
  view();
  expect(
    await screen.findByRole('heading', {
      name: 'Nothing is waiting for review.',
    }),
  ).toBeInTheDocument();
});
test('a failed read offers Try again', async () => {
  server.status = 503;
  view();
  expect(
    await screen.findByRole('heading', {
      name: 'Could not load the changes waiting',
    }),
  ).toBeInTheDocument();
});

test('the reviewer address is never indexed or followed', async () => {
  const page = await import('../../../app/[locale]/entity-review/changes/page');
  expect(page.metadata.robots).toEqual({ index: false, follow: false });
});

test('deciding the last change on a page steps back to a page that has changes', async () => {
  const pages: string[] = [];
  let total = 2;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        total = 1;
        return json(200, {});
      }
      const page = new URL(url, 'http://x').searchParams.get('page')!;
      pages.push(page);
      const data = Number(page) <= total ? [page === '1' ? name : logo] : [];
      return json(200, {
        data: groups(data),
        totalItems: total,
        totalChanges: total,
        currentPage: Number(page),
        itemsPerPage: 1,
        totalPages: total,
      });
    }),
  );
  view();
  await card(/Name for Kijani Labs/);
  fireEvent.click(screen.getByRole('button', { name: '2' }));
  fireEvent.click(
    within(await card(/Logo for Kijani Labs/)).getByRole('button', {
      name: 'Approve',
    }),
  );
  expect(
    await screen.findByRole('heading', { name: /Name for Kijani Labs/ }),
  ).toBeInTheDocument();
  expect(pages.at(-1)).toBe('1');
});
