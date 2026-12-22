import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, test, vi } from 'vitest';
import { ReviewArea } from '@/components/review/ReviewArea';
import { renderUi } from '../ui/helpers';
import { counts } from '../../fixtures/review';
import {
  entitiesPage,
  reviewEntityDetail,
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
  usePathname: () => '/en/review/entities/open-ledger-tools/merge',
}));

// Covered by NotFoundGoals.test.tsx.
vi.mock('@/components/system/NotFoundGoals', () => ({
  NotFoundGoals: () => null,
  NotFoundSearch: () => null,
}));
const source = reviewEntityDetail.entity;
const other = {
  ...source,
  id: 'other',
  slug: 'ledger-tools-ltd',
  name: 'Ledger Tools Ltd',
  managers: 0,
};
const at = '2026-03-01T10:00:00Z';
const entries = [source, other].map((entity) => ({
  entity,
  status: entity.managers ? 'claimed' : 'unclaimed',
  created: { at, by: 'Public record', change: 'Profile created' },
  actions: reviewEntityDetail.actions,
  proposals: [
    {
      source: 'catalyst',
      id: 'one',
      title: 'A proposal',
      recordedOn: '2026-03-01',
    },
  ],
  linksInForce: reviewEntityDetail.linksInForce,
}));

function mount(
  opts: {
    pick?: boolean;
    detail?: boolean;
    proposed?: string;
    decision?: () => Promise<Response>;
    blocked?: boolean | (() => boolean);
    denied?: boolean;
  } = {},
) {
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    const path = new URL(url, 'https://api.test').pathname;
    if (path === '/entity-review/queues')
      return opts.denied
        ? new Response(null, { status: 404 })
        : Response.json(counts);
    if (path === '/entity-review/entities')
      return Response.json({
        ...entitiesPage,
        data: [
          { ...entitiesPage.data[0], entity: source },
          { ...entitiesPage.data[0], entity: other },
        ],
      });
    if (init?.method === 'POST')
      return (
        opts.decision?.() ??
        Response.json({
          into: other,
          merged: source,
          mergedAt: at,
          recordId: 'record-1',
        })
      );
    if (path.endsWith('/merge'))
      return Response.json({
        entries,
        proposedToStay: opts.proposed ?? source.slug,
        blockers: (
          typeof opts.blocked === 'function' ? opts.blocked() : opts.blocked
        )
          ? [
              {
                kind: 'untied_action',
                network: 'preview',
                actionRef: reviewEntityDetail.actions[0].ref,
              },
            ]
          : [],
      });
    return Response.json(reviewEntityDetail);
  });
  vi.stubGlobal('fetch', fetch);
  renderUi(
    <QueryClientProvider client={new QueryClient()}>
      <ReviewArea
        section="entities"
        id={source.slug}
        merge={!opts.detail}
        mergeWith={opts.pick || opts.detail ? undefined : other.slug}
      />
    </QueryClientProvider>,
  );
  return fetch;
}
afterEach(() => vi.unstubAllGlobals());

test('links to the merge picker from the entity page', async () => {
  mount({ detail: true });
  expect(
    await screen.findByRole('link', { name: 'Merge with another entry' }),
  ).toHaveAttribute('href', `/en/review/entities/${source.slug}/merge`);
});
test('the picker excludes the source and links to the comparison', async () => {
  mount({ pick: true });
  const links = await screen.findAllByRole('link', { name: other.name });
  expect(links[0]).toHaveAttribute(
    'href',
    `/en/review/entities/${source.slug}/merge?with=${other.slug}`,
  );
  expect(
    screen.queryByRole('link', { name: source.name }),
  ).not.toBeInTheDocument();
});
test('defaults to the API recommendation and changes the consequences with the choice', async () => {
  mount();
  expect(
    await screen.findByRole('radio', { name: `Stays: ${source.name}` }),
  ).toHaveAttribute('aria-checked', 'true');
  expect(screen.getAllByText('A proposal')).toHaveLength(2);
  fireEvent.click(screen.getByRole('radio', { name: `Goes: ${other.name}` }));
  expect(
    screen.getByText(
      `Both Records are kept and joined, by date. An entry “Merged with ${source.name}” is added.`,
    ),
  ).toBeVisible();
});
test('honors the older-entry recommendation when it is the second entry', async () => {
  mount({ proposed: other.slug });
  expect(
    await screen.findByRole('radio', { name: `Stays: ${other.name}` }),
  ).toHaveAttribute('aria-checked', 'true');
});
test('focuses confirmation, keeps both on Escape, and only posts after confirming', async () => {
  const fetch = mount({ proposed: other.slug });
  const trigger = await screen.findByRole('button', {
    name: 'Merge the entries…',
  });
  fireEvent.click(trigger);
  let dialog = await screen.findByRole('dialog');
  expect(
    within(dialog).getByRole('heading', {
      name: `Merge ${source.name} into ${other.name}?`,
    }),
  ).toHaveFocus();
  expect(within(dialog).getByText(/This cannot be undone here/)).toBeVisible();
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
  );
  expect(trigger).toHaveFocus();
  expect(
    fetch.mock.calls.filter(([, init]) => init?.method === 'POST'),
  ).toHaveLength(0);
  fireEvent.click(trigger);
  dialog = await screen.findByRole('dialog');
  const confirm = within(dialog).getByRole('button', { name: 'Merge entries' });
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  expect(
    await screen.findByRole('link', { name: `Open ${other.name}` }),
  ).toHaveAttribute('href', `/en/review/entities/${other.slug}`);
  expect(
    fetch.mock.calls.filter(([, init]) => init?.method === 'POST'),
  ).toEqual([
    [
      expect.stringContaining(`/entities/${source.slug}/merge`),
      expect.objectContaining({ body: JSON.stringify({ into: other.slug }) }),
    ],
  ]);
});
test('a rejected write keeps the choice and does not show success', async () => {
  mount({
    proposed: other.slug,
    decision: async () => new Response(null, { status: 500 }),
  });
  fireEvent.click(
    await screen.findByRole('button', { name: 'Merge the entries…' }),
  );
  const dialog = await screen.findByRole('dialog');
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Merge entries' }),
  );
  expect(
    await within(dialog).findByText('The merge was not confirmed'),
  ).toBeVisible();
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Keep both entries' }),
  );
  expect(
    screen.getByRole('radio', { name: `Stays: ${other.name}` }),
  ).toHaveAttribute('aria-checked', 'true');
  expect(screen.queryByText('Entries merged')).not.toBeInTheDocument();
});
test('blocks confirmation where the comparison API reports a conflict', async () => {
  mount({ blocked: true });
  expect(await screen.findByText('Settle these before merging')).toBeVisible();
  expect(
    screen.getByRole('button', { name: 'Merge the entries…' }),
  ).toBeDisabled();
});
test('does not request the comparison when review access is denied', async () => {
  const fetch = mount({ denied: true });
  await waitFor(() => expect(fetch).toHaveBeenCalled());
  expect(
    screen.queryByRole('heading', { name: 'Merge two entries' }),
  ).not.toBeInTheDocument();
  expect(
    fetch.mock.calls.every(([url]) => url.endsWith('/entity-review/queues')),
  ).toBe(true);
});
test('a conflicting write offers a fresh comparison that shows the new blockers', async () => {
  let posted = false;
  const fetch = mount({
    blocked: () => posted,
    decision: async () => {
      posted = true;
      return new Response(null, { status: 409 });
    },
  });
  fireEvent.click(
    await screen.findByRole('button', { name: 'Merge the entries…' }),
  );
  const dialog = await screen.findByRole('dialog');
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Merge entries' }),
  );
  expect(
    await within(dialog).findByText(/Compare them again before retrying/),
  ).toBeVisible();
  expect(
    within(dialog).getByRole('button', { name: 'Merge entries' }),
  ).toBeDisabled();
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Compare again' }),
  );
  expect(await screen.findByText('Settle these before merging')).toBeVisible();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: 'Merge the entries…' }),
  ).toBeDisabled();
  expect(
    fetch.mock.calls.filter(([url]) => url.includes('/merge?with=')),
  ).toHaveLength(2);
});
