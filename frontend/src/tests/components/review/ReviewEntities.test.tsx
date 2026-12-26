import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { afterEach, expect, test, vi } from 'vitest';
import { ReviewArea } from '@/components/review/ReviewArea';
import { expectNoAxeViolations, renderUi } from '../ui/helpers';
import { counts, claimId } from '../../fixtures/review';
import {
  entitiesPage,
  reviewEntityDetail as detail,
  linkId,
  actionRef,
  linkedDRepId,
  legacyDRepId,
} from '../../fixtures/reviewEntities';
vi.mock('@/context/authContext', () => ({
  useAuth: () => ({
    isAuthenticated: true,
    isAuthenticating: false,
    accountInfo: { stakeKeyBech32: 'reviewer' },
  }),
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  usePathname: () => '/en/review/entities',
}));
vi.mock('@/navigation', async (original) => ({
  ...(await original<typeof import('@/navigation')>()),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
function mount(
  id?: string,
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
) {
  return renderUi(
    <QueryClientProvider client={client}>
      <ReviewArea section="entities" id={id} />
    </QueryClientProvider>,
  );
}
function api(body: unknown = detail, decide?: () => Response) {
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    const path = new URL(url, 'https://api.test').pathname;
    if (init?.method === 'POST') return decide?.() ?? Response.json({});
    if (path === '/entity-review/queues') return Response.json(counts);
    return Response.json(typeof body === 'function' ? body(url) : body);
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}
afterEach(() => vi.unstubAllGlobals());
test('look-up has search and the five columns; search resets pagination', async () => {
  const fetch = api(entitiesPage);
  mount();
  // The list becomes available only after the permission read and the entity-page read.
  expect(
    await screen.findByRole('table', { name: 'Entities' }, { timeout: 5000 }),
  ).toBeVisible();
  for (const name of [
    'Entity',
    'Kind',
    'Managers',
    'Links in force',
    'Waiting',
  ])
    expect(screen.getByRole('columnheader', { name })).toBeVisible();
  expect(
    screen.getAllByRole('link', { name: 'Open Ledger Tools' })[0],
  ).toHaveAttribute('href', '/en/review/entities/open-ledger-tools');
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search entities' }), {
    target: { value: 'Ledger' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Search' }));
  await waitFor(() =>
    expect(
      fetch.mock.calls.some(
        ([url]) =>
          new URL(url, 'https://test').searchParams.get('q') === 'Ledger',
      ),
    ).toBe(true),
  );
});
test.each(['revoke', 'remove', 'untie', 'unlink'] as const)(
  '%s requires a reason, previews it, retains it on failure, then refreshes',
  async (kind) => {
    let saved = false;
    let attempts = 0;
    const cases = {
      revoke: {
        trigger: 'Revoke',
        confirm: 'Revoke link',
        done: 'Link revoked',
        heading: 'Ended',
        route: `wallet-links/${linkId}/revoke`,
        changed: {
          ...detail,
          linksInForce: [],
          endedLinks: [
            {
              ...detail.linksInForce[0],
              state: 'revoked',
              endedBy: 'Lido Nation',
              endedAt: '2026-12-05T12:00:00Z',
              reason: 'Wrong attribution',
            },
          ],
        },
      },
      remove: {
        trigger: 'Remove manager',
        confirm: 'Remove manager',
        done: 'Manager removed',
        heading: 'Managers (0)',
        route: `managers/${claimId}/remove`,
        changed: {
          ...detail,
          managers: [],
          entity: { ...detail.entity, managers: 0 },
          status: 'unclaimed',
        },
      },
      untie: {
        trigger: 'Untie',
        confirm: 'Untie action',
        done: 'Action untied',
        heading: 'Untied',
        route: `actions/${encodeURIComponent(actionRef)}/untie`,
        changed: {
          ...detail,
          actions: [],
          untiedActions: [
            {
              ...detail.actions[0],
              untiedAt: '2026-12-05T12:00:00Z',
              reason: 'Wrong attribution',
            },
          ],
        },
      },
      unlink: {
        trigger: 'Unlink',
        confirm: 'Unlink DRep',
        done: 'DRep unlinked',
        heading: 'DReps linked (0)',
        route: `dreps/${linkedDRepId}/unlink`,
        changed: { ...detail, dreps: [] },
      },
    };
    const scenario = cases[kind];
    const fetch = api(
      () => (saved ? scenario.changed : detail),
      () => {
        if (attempts++ === 0) return new Response(null, { status: 500 });
        saved = true;
        return Response.json({});
      },
    );
    mount('open-ledger-tools');
    const trigger = await screen.findByRole('button', {
      name: scenario.trigger,
    });
    fireEvent.click(trigger);
    const dialog = await screen.findByRole('dialog');
    await waitFor(() =>
      expect(within(dialog).getByRole('heading', { level: 2 })).toHaveFocus(),
    );
    const confirm = () =>
      within(dialog).getByRole('button', {
        name: scenario.confirm,
      });
    fireEvent.click(confirm());
    expect(
      fetch.mock.calls.filter(([, init]) => init?.method === 'POST'),
    ).toHaveLength(0);
    const reason = within(dialog).getByRole('textbox', {
      name: 'Reason (shown in the Record)',
    });
    expect(reason).toHaveAttribute('aria-invalid', 'true');
    fireEvent.input(reason, { target: { value: '  Wrong attribution  ' } });
    if (kind !== 'remove')
      expect(dialog.querySelector('[data-review-writes]')).toHaveTextContent(
        'Wrong attribution',
      );
    if (kind === 'remove')
      expect(dialog).toHaveTextContent(
        'The last manager was removed by Lido Nation: the profile is not claimed',
      );
    fireEvent.click(confirm());
    expect(
      await within(dialog).findByText('Your change was not saved'),
    ).toBeVisible();
    expect(reason).toHaveValue('  Wrong attribution  ');
    fireEvent.click(confirm());
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
    expect(await screen.findByText(scenario.done)).toBeVisible();
    const [url, init] = fetch.mock.calls
      .filter(([, i]) => i?.method === 'POST')
      .at(-1)!;
    expect(url).toContain(scenario.route);
    expect(JSON.parse(String(init?.body))).toEqual({
      reason: 'Wrong attribution',
    });
    await waitFor(() =>
      expect(
        screen.getByRole('heading', {
          name: scenario.heading,
        }),
      ).toBeVisible(),
    );
  },
);
test('a DRep is linked only with an ID and an evidence address, and a refusal keeps what was written', async () => {
  let status = 404;
  const fetch = api(detail, () =>
    status === 200 ? Response.json({}) : new Response(null, { status }),
  );
  mount('open-ledger-tools');
  const trigger = await screen.findByRole('button', { name: 'Link a DRep' });
  fireEvent.click(trigger);
  const dialog = await screen.findByRole('dialog', {
    name: 'Link a DRep to Open Ledger Tools',
  });
  const field = (name: string) => within(dialog).getByRole('textbox', { name });
  const save = () =>
    fireEvent.click(within(dialog).getByRole('button', { name: 'Link DRep' }));
  const posts = () => fetch.mock.calls.filter(([, i]) => i?.method === 'POST');

  fireEvent.input(field('Address of the source'), {
    target: { value: 'http://example.test/drep' },
  });
  save();
  expect(posts()).toHaveLength(0);
  expect(field('DRep ID')).toHaveFocus();
  for (const name of [
    'DRep ID',
    'Address of the source',
    'What the source says (kept private)',
  ])
    expect(field(name)).toHaveAttribute('aria-invalid', 'true');
  await expectNoAxeViolations(dialog);

  // The Record keeps the CIP-129 form of an older spelling, and so does its preview.
  fireEvent.input(field('DRep ID'), { target: { value: legacyDRepId } });
  expect(dialog.querySelector('[data-review-writes]')).toHaveTextContent(
    `DRep ${linkedDRepId} linked to this entity`,
  );
  fireEvent.input(field('DRep ID'), { target: { value: ` ${linkedDRepId} ` } });
  save();
  expect(posts()).toHaveLength(0);
  expect(field('Address of the source')).toHaveFocus();
  fireEvent.input(field('Address of the source'), {
    target: { value: 'https://example.test/drep' },
  });
  fireEvent.input(field('What the source says (kept private)'), {
    target: { value: 'Its own site gives this ID' },
  });
  expect(dialog.querySelector('[data-review-writes]')).toHaveTextContent(
    `DRep ${linkedDRepId} linked to this entity`,
  );
  save();
  expect(
    await within(dialog).findByText(/No DRep with this ID was found/),
  ).toBeVisible();
  status = 409;
  save();
  expect(
    await within(dialog).findByText(/already linked to an entity/),
  ).toBeVisible();
  expect(field('DRep ID')).toHaveValue(` ${linkedDRepId} `);
  status = 200;
  save();
  expect(await screen.findByText('DRep linked')).toBeVisible();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  const [url, init] = posts().at(-1)!;
  expect(url).toMatch(/\/entity-review\/entities\/[^/]+\/dreps$/);
  expect(JSON.parse(String(init?.body))).toEqual({
    drepId: linkedDRepId,
    evidenceUrl: 'https://example.test/drep',
    statement: 'Its own site gives this ID',
  });
});
test('only the last manager gets the warning; Keep returns focus and sends nothing', async () => {
  const fetch = api({
    ...detail,
    managers: [
      ...detail.managers,
      { ...detail.managers[0], claimId: linkId, name: 'Joseph Mwangi' },
    ],
  });
  mount('open-ledger-tools');
  const button = (
    await screen.findAllByRole('button', { name: 'Remove manager' })
  )[0];
  fireEvent.click(button);
  const dialog = await screen.findByRole('dialog');
  expect(dialog).not.toHaveTextContent('anyone may claim');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Keep manager' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(button).toHaveFocus();
  expect(fetch.mock.calls.filter(([, i]) => i?.method === 'POST')).toHaveLength(
    0,
  );
});
test('list empty, load failure and not found are distinct; detail has no axe violations', async () => {
  api({ data: [], totalPages: 0 });
  let view = mount();
  expect(await screen.findByText('Nothing matches')).toBeVisible();
  view.unmount();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      url.includes('/queues')
        ? Response.json(counts)
        : new Response(null, { status: 500 }),
    ),
  );
  view = mount();
  expect(
    await screen.findByText('We could not load the entities'),
  ).toBeVisible();
  view.unmount();
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(null, { status: 404 })),
  );
  view = mount('open-ledger-tools');
  await waitFor(() =>
    expect(
      view.container.querySelector('[data-system-page="not-found"]'),
    ).toBeInTheDocument(),
  );
  view.unmount();
  api();
  view = mount('open-ledger-tools');
  await screen.findByRole('heading', { name: 'Managers (1)' });
  await expectNoAxeViolations(view.container);
});

test('a detail denied after the counts gate does not expose entity data', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      url.includes('/queues')
        ? Response.json(counts)
        : new Response(null, { status: 404 }),
    ),
  );
  const view = mount('open-ledger-tools');
  await waitFor(() =>
    expect(
      view.container.querySelector('[data-system-page="not-found"]'),
    ).toBeInTheDocument(),
  );
  expect(screen.queryByText('Amina Otieno')).toBeNull();
});

test('changing entity addresses discards the old dialog and its reason', async () => {
  api((url: string) =>
    url.includes('second-entity')
      ? {
          ...detail,
          entity: {
            ...detail.entity,
            id: 'ent_second',
            slug: 'second-entity',
            name: 'Second entity',
          },
        }
      : detail,
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  function RouteHarness() {
    const [id, setId] = useState('open-ledger-tools');
    return (
      <QueryClientProvider client={client}>
        <button onClick={() => setId('second-entity')}>Change address</button>
        <ReviewArea section="entities" id={id} />
      </QueryClientProvider>
    );
  }
  renderUi(<RouteHarness />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Remove manager' }),
  );
  fireEvent.input(
    screen.getByRole('textbox', { name: 'Reason (shown in the Record)' }),
    { target: { value: 'Private reason for first entity' } },
  );
  fireEvent.click(screen.getByText('Change address'));
  await screen.findByRole('heading', { level: 1, name: 'Second entity' });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.queryByText('Private reason for first entity')).toBeNull();
});

test('a conflicting decision keeps the reason and asks for a real reload', async () => {
  api(detail, () => new Response(null, { status: 409 }));
  mount('open-ledger-tools');
  fireEvent.click(await screen.findByRole('button', { name: 'Untie' }));
  const dialog = await screen.findByRole('dialog');
  const field = within(dialog).getByRole('textbox', {
    name: 'Reason (shown in the Record)',
  });
  fireEvent.input(field, { target: { value: 'Wrong attribution' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Untie action' }));
  expect(
    await within(dialog).findByText(
      'Someone else changed this entity. Reload the page before trying again.',
    ),
  ).toBeVisible();
  expect(field).toHaveValue('Wrong attribution');
  expect(
    screen.getByRole('heading', { name: 'Governance actions tied (1)' }),
  ).toBeVisible();
});
test('a saved decision drops every public entity cache, the directory too', async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const keys = {
    directory: ['entities-directory', ''],
    profile: ['entity-profile', 'open-ledger-tools'],
    links: ['entity-wallet-links', 'open-ledger-tools', 'public'],
    drep: ['getSingleDRepKey', linkedDRepId],
    unrelated: ['voters', 'reviewer'],
  };
  for (const key of Object.values(keys)) client.setQueryData(key, {});
  api();
  mount('open-ledger-tools', client);
  fireEvent.click(await screen.findByRole('button', { name: 'Untie' }));
  const dialog = await screen.findByRole('dialog');
  fireEvent.input(
    within(dialog).getByRole('textbox', {
      name: 'Reason (shown in the Record)',
    }),
    { target: { value: 'Wrong attribution' } },
  );
  fireEvent.click(within(dialog).getByRole('button', { name: 'Untie action' }));
  expect(await screen.findByText('Action untied')).toBeVisible();
  const invalidated = (key: string[]) =>
    client.getQueryState(key)?.isInvalidated;
  expect(invalidated(keys.directory)).toBe(true);
  expect(invalidated(keys.profile)).toBe(true);
  expect(invalidated(keys.links)).toBe(true);
  expect(invalidated(keys.drep)).toBe(true);
  expect(invalidated(keys.unrelated)).toBe(false);
});
