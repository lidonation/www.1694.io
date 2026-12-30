import { fireEvent, screen, within, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, test, vi } from 'vitest';
import { ReviewArea } from '@/components/review/ReviewArea';
import { renderUi, expectNoAxeViolations } from '../ui/helpers';
import { kijani, counts } from '../../fixtures/review';
const id = '12345678-1234-4234-8234-123456789012';
const item = {
  id,
  submittedAt: '2026-12-04T10:00:00Z',
  entity: kijani,
  action: {
    ref: 'a'.repeat(64) + '#1',
    id: 'gov_action1test',
    title: 'Swahili training',
    kind: 'Info action',
    submittedAt: '2026-08-12T10:00:00Z',
    authors: ['Mwangaza Guild'],
    tiedEntities: [],
  },
  statement: 'We wrote it.',
  evidenceUrl: 'https://example.test/proof',
  chain: { returnAddress: 'stake_test1return', linkInForce: true },
};
vi.mock('@/context/authContext', () => ({
  useAuth: () => ({
    isAuthenticated: true,
    isAuthenticating: false,
    sessionChange: false,
    accountInfo: { stakeKeyBech32: 'stake_test1reviewer' },
  }),
}));
vi.mock('@/navigation', async (original) => ({
  ...(await original<typeof import('@/navigation')>()),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
afterEach(() => vi.unstubAllGlobals());
const suggestion = {
  id,
  kind: 'suggest_work',
  submittedAt: '2026-12-30T10:00:00Z',
  entity: kijani,
  work: {
    kind: 'github_repository',
    ref: 'kijani/tool',
    title: 'kijani/tool',
    listed: false,
    otherEntities: [{ id: 'ent_other', slug: 'other', name: 'Other Labs' }],
  },
  award: {
    title: 'Training grant',
    source: 'intersect-grants',
    id: 'grant-1',
    link: null,
  },
  evidenceUrl: 'https://example.test/report',
};
function api(status = 200, list: unknown = [item], detail: object = item) {
  const fetch = vi.fn(async (url, init) => {
    const path = new URL(url, 'http://api.test').pathname;
    if (path.endsWith('/queues'))
      return Response.json({ ...counts, ties: 1, total: 9 });
    if (init?.method === 'POST') return new Response('{}', { status });
    if (path.endsWith(`/ties/${id}`)) return Response.json(detail);
    if (path.endsWith('/ties'))
      return status === 503
        ? new Response(null, { status })
        : Response.json(list);
    return new Response(null, { status: 404 });
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}
function mount(detail = false) {
  return renderUi(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ReviewArea section="ties" id={detail ? id : undefined} />
    </QueryClientProvider>,
  );
}
test('Ties list and count, no entity fallback and current chain facts in the detail', async () => {
  api();
  const { unmount } = mount();
  await screen.findAllByRole('link', { name: /Kijani Labs/ });
  expect(screen.getByRole('link', { name: 'Ties, 1 waiting' })).toBeVisible();
  unmount();
  const { container } = mount(true);
  await screen.findByRole('heading', { name: 'Tie an action: Kijani Labs' });
  for (const text of [
    'Swahili training',
    'Mwangaza Guild',
    'No entity',
    'We wrote it.',
    'A linked return address shows who gets the deposit back, not who wrote the action.',
  ])
    expect(screen.getByText(text)).toBeVisible();
  await expectNoAxeViolations(container);
});
test('loading, empty and failed queues with retry', async () => {
  let resolve: (r: Response) => void = () => {};
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url) =>
      String(url).endsWith('/queues')
        ? Response.json({ ...counts, ties: 0 })
        : new Promise<Response>((r) => {
            resolve = r;
          }),
    ),
  );
  const { unmount } = mount();
  await screen.findByRole('heading', { name: 'Ties' });
  expect(screen.getByText('Loading…')).toBeVisible();
  resolve(Response.json([]));
  await screen.findByText('No tie is waiting');
  unmount();
  api(503);
  mount();
  await screen.findByText('We could not load the Ties');
  expect(screen.getByRole('button', { name: 'Try again' })).toBeVisible();
});
test('required refusal reason, live exact What this writes, retained save failure and decided state', async () => {
  const fetch = api();
  mount(true);
  await screen.findByRole('heading', { name: 'Tie an action: Kijani Labs' });
  fireEvent.click(screen.getByRole('radio', { name: /Refuse/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Save decision' }));
  expect(
    fetch.mock.calls.filter(([, init]) => init?.method === 'POST'),
  ).toHaveLength(0);
  await screen.findAllByText('Write why you refuse. The manager reads it.');
  const reason = screen.getByRole('textbox', {
    name: 'Reason, if you refuse (the manager reads it)',
  });
  fireEvent.input(reason, { target: { value: 'The authors say otherwise.' } });
  const writes = within(document.querySelector('[data-review-writes]')!);
  expect(writes.getByText(/The reason, in the reviewer/)).toHaveTextContent(
    'The authors say otherwise.',
  );
  expect(writes.getByText('Nothing. A refusal is never public.')).toBeVisible();
  expect(writes.queryByText(/The action page then/)).toBeNull();
  fetch.mockImplementationOnce(async () => new Response(null, { status: 503 }));
  fireEvent.click(screen.getByRole('button', { name: 'Save decision' }));
  await screen.findByText('Your decision was not saved');
  expect(reason).toHaveValue('The authors say otherwise.');
  fireEvent.click(screen.getByRole('button', { name: 'Save decision' }));
  await screen.findByText('Action refused');
  expect(screen.queryByRole('button', { name: 'Save decision' })).toBeNull();
  await waitFor(() =>
    expect(
      fetch.mock.calls.filter(([, init]) => init?.method === 'POST'),
    ).toHaveLength(2),
  );
});
test('tie previews public Record and action attribution, posts the tie decision', async () => {
  const fetch = api();
  mount(true);
  await screen.findByRole('heading', { name: 'Tie an action: Kijani Labs' });
  fireEvent.click(
    screen.getByRole('radio', { name: /Tie the action to Kijani Labs/ }),
  );
  expect(
    screen.getByText(
      /Governance action "Swahili training" tied to this entity/,
    ),
  ).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Save decision' }));
  await screen.findByText('Action tied');
  expect(
    JSON.parse(
      fetch.mock.calls.find(([, init]) => init?.method === 'POST')![1].body,
    ),
  ).toEqual({ decision: 'tie' });
});

test('already decided at save is a stale warning, not a second write; denied reviewers see no detail', async () => {
  const fetch = api(409);
  const { unmount } = mount(true);
  await screen.findByRole('heading', { name: 'Tie an action: Kijani Labs' });
  fireEvent.click(
    screen.getByRole('radio', { name: /Tie the action to Kijani Labs/ }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Save decision' }));
  await screen.findByText('This request is already decided');
  expect(screen.getByRole('button', { name: 'Save decision' })).toBeDisabled();
  expect(
    fetch.mock.calls.filter(([, init]) => init?.method === 'POST'),
  ).toHaveLength(1);
  unmount();
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(null, { status: 404 })),
  );
  const { container } = mount(true);
  await waitFor(() =>
    expect(
      container.querySelector('[data-system-page="not-found"]'),
    ).toBeInTheDocument(),
  );
  expect(screen.queryByText('We wrote it.')).toBeNull();
});

test('an action with a blank title shows its ID in the queue, not an empty cell', async () => {
  api(200, [{ ...item, action: { ...item.action, title: '  ' } }]);
  mount();
  const cells = await screen.findAllByText('gov_action1test');
  for (const cell of cells) expect(cell).not.toBeEmptyDOMElement();
});

test('a suggestion about work waits in the same queue and is added with one decision', async () => {
  const fetch = api(200, [suggestion], suggestion);
  const { unmount } = mount();
  expect(
    await screen.findAllByText('kijani/tool for Training grant'),
  ).not.toHaveLength(0);
  unmount();
  const { container } = mount(true);
  await screen.findByRole('heading', { name: 'Suggest work: Kijani Labs' });
  expect(screen.getByRole('link', { name: /kijani\/tool/ })).toHaveAttribute(
    'href',
    'https://github.com/kijani/tool',
  );
  expect(screen.getByText('Intersect')).toBeVisible();
  expect(screen.getByRole('link', { name: 'Other Labs' })).toBeVisible();
  expect(screen.getByText(/it is marked shared on every entity/)).toBeVisible();
  fireEvent.click(
    screen.getByRole('radio', { name: /Add it to the Body of work/ }),
  );
  expect(
    screen.getByText(/kijani\/tool linked to the award "Training grant"/),
  ).toBeVisible();
  await expectNoAxeViolations(container);
  fireEvent.click(screen.getByRole('button', { name: 'Save decision' }));
  await screen.findByText('Work added');
  expect(
    JSON.parse(
      fetch.mock.calls.find(([, init]) => init?.method === 'POST')![1].body,
    ),
  ).toEqual({ decision: 'tie' });
});

test('a report about a wrong link says what removing it does', async () => {
  const report = {
    ...suggestion,
    kind: 'report_link',
    award: { ...suggestion.award, link: 'confirmed' },
  };
  api(200, [report], report);
  mount(true);
  await screen.findByRole('heading', {
    name: 'Report a wrong link: Kijani Labs',
  });
  expect(screen.getByText('Linked and confirmed')).toBeVisible();
  expect(screen.queryByText(/marked shared/)).toBeNull();
  fireEvent.click(screen.getByRole('radio', { name: /Remove the link/ }));
  expect(
    screen.getByText(/kijani\/tool no longer linked to the award/),
  ).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Save decision' }));
  expect(await screen.findAllByText('Link removed')).not.toHaveLength(0);
});

test('a request that cannot be approved any more can still be refused', async () => {
  const fetch = api(200, [suggestion], suggestion);
  mount(true);
  await screen.findByRole('heading', { name: 'Suggest work: Kijani Labs' });
  fireEvent.click(
    screen.getByRole('radio', { name: /Add it to the Body of work/ }),
  );
  fetch.mockImplementationOnce(async () => new Response('{}', { status: 409 }));
  fireEvent.click(screen.getByRole('button', { name: 'Save decision' }));
  await screen.findByText('This request cannot be approved');
  fireEvent.click(screen.getByRole('radio', { name: /Refuse/ }));
  fireEvent.input(
    screen.getByRole('textbox', {
      name: 'Reason, if you refuse (the manager reads it)',
    }),
    { target: { value: 'It is listed already.' } },
  );
  fireEvent.click(screen.getByRole('button', { name: 'Save decision' }));
  await screen.findByText('Request refused');
});
