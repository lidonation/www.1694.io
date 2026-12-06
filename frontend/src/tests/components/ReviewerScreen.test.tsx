import { fireEvent, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, test, vi } from 'vitest';
import { ReviewerScreen } from '@/components/entities/ReviewerScreen';
import { renderUi } from './ui/helpers';

const session = vi.hoisted(() => ({
  isAuthenticated: false,
  isAuthenticating: false,
  sessionChange: false,
}));
vi.mock('@/context/authContext', () => ({ useAuth: () => session }));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  usePathname: () => '/en/review',
}));

vi.mock('@/navigation', async (original) => ({
  ...(await original<typeof import('@/navigation')>()),
  useRouter: () => ({ push: vi.fn() }),
}));

const id = '854e0ad6-488f-4efb-81f9-41b45bd390d2';
const claim = {
  id,
  entityId: 'ent_test',
  submittedAt: '2026-12-01T10:00:00Z',
  state: 'in_review',
  name: 'Private claimant',
  role: 'Director',
  email: 'private@example.test',
  emailConfirmedAt: '2026-12-01T10:10:00Z',
  code: 'private-code',
  publishedCodeUrl: 'https://example.test/proof',
  note: '',
  stakeKey: 'stake_test',
  reason: null,
};
function mount(
  queue: 'claims' | 'disputes' | 'changes' = 'claims',
  item?: string,
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return renderUi(
    <QueryClientProvider client={client}>
      <ReviewerScreen queue={queue} id={item} />
    </QueryClientProvider>,
  );
}
afterEach(() => {
  vi.unstubAllGlobals();
  session.isAuthenticated = false;
});

test.each(['claims', 'disputes', 'changes'] as const)(
  'uses the server denial for %s before mounting reviewer navigation',
  async (queue) => {
    const fetch = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 404 }));
    vi.stubGlobal('fetch', fetch);
    const view = mount(queue);
    expect(
      screen.queryByRole('navigation', { name: 'Review queues' }),
    ).not.toBeInTheDocument();
    await waitFor(() =>
      expect(
        view.container.querySelector('[data-system-page="not-found"]'),
      ).toBeInTheDocument(),
    );
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining('/entity-review/'),
      expect.objectContaining({ cache: 'no-store', credentials: 'include' }),
    );
    expect(screen.queryByText('Private claimant')).not.toBeInTheDocument();
  },
);

test('requires a decline reason, keeps it on failure and reads the decided claim back', async () => {
  session.isAuthenticated = true;
  let done = false;
  let first = true;
  const fetch = vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method !== 'POST')
      return Response.json(
        done
          ? { ...claim, state: 'declined', reason: 'Reason as written.' }
          : claim,
      );
    if (first) {
      first = false;
      return new Response(null, { status: 500 });
    }
    done = true;
    return Response.json({});
  });
  vi.stubGlobal('fetch', fetch);
  mount('claims', id);
  fireEvent.click(await screen.findByRole('radio', { name: 'Decline' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save decision' }));
  expect(
    await screen.findByText('Enter your reason before saving.'),
  ).toBeVisible();
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('textbox', { name: 'Reason' })).toHaveFocus();
  fireEvent.input(screen.getByRole('textbox', { name: 'Reason' }), {
    target: { value: 'Reason as written.' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save decision' }));
  expect(await screen.findByText(/Could not save your decision/)).toBeVisible();
  expect(screen.getByRole('textbox', { name: 'Reason' })).toHaveValue(
    'Reason as written.',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Save decision' }));
  await waitFor(() => {
    expect(
      screen.queryByRole('textbox', { name: 'Reason' }),
    ).not.toBeInTheDocument();
    expect(screen.getByText('Reason as written.')).toBeVisible();
  });
  expect(screen.getByText('Decision saved')).toBeVisible();
  expect(fetch).toHaveBeenCalledWith(
    `/entity-review/claims/${id}/decide`,
    expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({
        decision: 'decline',
        reason: 'Reason as written.',
      }),
    }),
  );
});

test('refreshes a stale dispute without resubmitting its outcome', async () => {
  session.isAuthenticated = true;
  const reference = 'dsp_e3ea8a39-9267-4727-8cb3-d5d74a95fbaa';
  const fetch = vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === 'POST') return new Response(null, { status: 409 });
    const closed = fetch.mock.calls.length > 1;
    return Response.json({
      reference,
      entityId: claim.entityId,
      submittedAt: claim.submittedAt,
      state: closed ? 'closed' : 'open',
      subject: 'wrong_wallet',
      text: 'Wallet &lt;name&gt;',
      email: 'reporter@example.test',
      account: null,
      outcome: closed ? 'Already resolved.' : null,
    });
  });
  vi.stubGlobal('fetch', fetch);
  mount('disputes', reference);
  const input = await screen.findByRole('textbox', { name: 'Outcome' });
  expect(screen.getByText('Wallet <name>')).toBeVisible();
  fireEvent.input(input, { target: { value: 'My draft outcome.' } });
  fireEvent.click(screen.getByRole('button', { name: 'Close dispute' }));
  const reload = await screen.findByRole('button', { name: 'Reload item' });
  expect(input).toHaveValue('My draft outcome.');
  expect(screen.getByRole('button', { name: 'Close dispute' })).toBeDisabled();
  fireEvent.click(reload);
  expect(await screen.findByText('Already resolved.')).toBeVisible();
  expect(
    fetch.mock.calls.filter(([, init]) => init?.method === 'POST'),
  ).toHaveLength(1);
});

test('closes a dispute as the review API takes it: with no change, in the reviewer words', async () => {
  session.isAuthenticated = true;
  const reference = 'dsp_5b0f3c1e-9a2d-4c7e-8f61-2d4a6b8c0e13';
  const fetch = vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === 'POST') return Response.json({ reference });
    return Response.json({
      reference,
      entityId: claim.entityId,
      submittedAt: claim.submittedAt,
      state: 'open',
      subject: 'wrong_detail',
      text: 'The website is wrong.',
      email: 'reporter@example.test',
      account: null,
      outcome: null,
    });
  });
  vi.stubGlobal('fetch', fetch);
  mount('disputes', reference);
  fireEvent.input(await screen.findByRole('textbox', { name: 'Outcome' }), {
    target: { value: 'The website is right.' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Close dispute' }));
  await waitFor(() =>
    expect(
      fetch.mock.calls.filter(([, init]) => init?.method === 'POST'),
    ).toHaveLength(1),
  );
  const [url, init] = fetch.mock.calls.find(
    ([, init]) => init?.method === 'POST',
  )!;
  expect(url).toMatch(
    new RegExp(`/entity-review/disputes/${reference}/close$`),
  );
  expect(JSON.parse(String(init?.body))).toEqual({
    changed: false,
    words: 'The website is right.',
  });
});

test('shows the signed-in evidence but no decision controls for an unconfirmed claim', async () => {
  session.isAuthenticated = true;
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(
      Response.json({
        ...claim,
        emailConfirmedAt: null,
        publishedCodeUrl: 'javascript:alert(1)',
      }),
    ),
  );
  mount('claims', id);
  expect(
    await screen.findByText('Wait for the claimant to confirm their email.'),
  ).toBeVisible();
  expect(
    screen.queryByRole('button', { name: 'Save decision' }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole('link', { name: /evidence website/ }),
  ).not.toBeInTheDocument();
});

test('starts an eligible claim, then approves it with the guarded endpoint', async () => {
  session.isAuthenticated = true;
  let state = 'submitted';
  const fetch = vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      const { decision } = JSON.parse(String(init.body));
      if (decision === 'start_review' && state === 'submitted')
        state = 'in_review';
      else if (decision === 'approve' && state === 'in_review')
        state = 'approved';
      else return new Response(null, { status: 409 });
    }
    return Response.json({ ...claim, state });
  });
  vi.stubGlobal('fetch', fetch);
  mount('claims', id);
  fireEvent.click(await screen.findByRole('button', { name: 'Start review' }));
  fireEvent.click(await screen.findByRole('radio', { name: 'Approve' }));
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Save decision' })).toBeEnabled(),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Save decision' }));
  expect(await screen.findByText('Approved')).toBeVisible();
  expect(
    fetch.mock.calls.filter(([, init]) => init?.method === 'POST'),
  ).toHaveLength(2);
});

test('a non-reviewer wallet also sees not found on a direct item', async () => {
  session.isAuthenticated = true;
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(new Response(null, { status: 404 })),
  );
  const view = mount('claims', id);
  await waitFor(() =>
    expect(
      view.container.querySelector('[data-system-page="not-found"]'),
    ).toBeInTheDocument(),
  );
  expect(
    screen.queryByRole('navigation', { name: 'Review queues' }),
  ).not.toBeInTheDocument();
});
