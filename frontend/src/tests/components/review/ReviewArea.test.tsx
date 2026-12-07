import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { ReviewArea } from '@/components/review/ReviewArea';
import type { ReviewSection } from '@/services/requests/reviewer';
import { expectNoAxeViolations, renderUi } from '../ui/helpers';
import {
  changes,
  claim,
  claimId,
  counts,
  dispute,
  disputeId,
  inReview,
  openLedger,
  otherClaimId,
  otherPlutusId,
  plutus,
  plutusId,
  reviewer,
  unconfirmed,
} from '../../fixtures/review';

const session = vi.hoisted(() => ({
  isAuthenticated: true,
  isAuthenticating: false,
  sessionChange: false,
  accountInfo: { stakeKeyBech32: 'stake1u8rvqreviewerxxxxxxxxxxxxxxq4lnz' },
}));
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock('@/context/authContext', () => ({ useAuth: () => session }));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  usePathname: () => '/en/review/claims',
}));
vi.mock('@/navigation', async (original) => ({
  ...(await original<typeof import('@/navigation')>()),
  useRouter: () => router,
}));

type Route = unknown | ((init?: RequestInit) => Response | Promise<Response>);
/** The review API by "METHOD /path" (or "/path" for GET); anything else is 404, as for an account off the list. */
function api(routes: Record<string, Route>) {
  const fetch = vi.fn(async (input: string, init?: RequestInit) => {
    const { pathname } = new URL(input, 'http://api.test');
    const method = init?.method ?? 'GET';
    const route =
      routes[`${method} ${pathname}`] ??
      (method === 'GET' ? routes[pathname] : undefined);
    if (route === undefined) return new Response(null, { status: 404 });
    if (typeof route === 'function') return route(init);
    if (route instanceof Response) return route.clone();
    return Response.json(route);
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}
const page = (data: unknown[]) => ({
  data,
  totalItems: data.length,
  currentPage: 1,
  itemsPerPage: 24,
  totalPages: data.length ? 1 : 0,
  totalChanges: data.length,
});
const failure = () => new Response(null, { status: 500 });
const posts = (fetch: ReturnType<typeof api>) =>
  fetch.mock.calls
    .filter(([, init]) => init?.method === 'POST')
    .map(([url, init]) => [
      new URL(url, 'http://api.test').pathname,
      JSON.parse(String(init?.body)),
    ]);
function mount(section?: ReviewSection, id?: string) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return renderUi(
    <QueryClientProvider client={client}>
      <ReviewArea section={section} id={id} />
    </QueryClientProvider>,
  );
}
const panel = () => document.querySelector<HTMLElement>('[data-review-panel]')!;
const writes = () =>
  within(document.querySelector<HTMLElement>('[data-review-writes]')!);
const noticeOf = (title: string) =>
  screen.getByText(title).closest('[data-review-notice]');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-05T12:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  router.push.mockReset();
  router.replace.mockReset();
  session.isAuthenticated = true;
  session.accountInfo.stakeKeyBech32 = reviewer;
});

describe('who may see the review area (spec 18 section 3)', () => {
  test.each([
    ['claims'],
    ['disputes'],
    ['changes'],
    ['plutus'],
    ['ties'],
    ['entities'],
  ] as const)(
    'an account off the list gets the site not-found page at /review/%s',
    async (section) => {
      const fetch = api({});
      const view = mount(section);
      await waitFor(() =>
        expect(
          view.container.querySelector('[data-system-page="not-found"]'),
        ).toBeInTheDocument(),
      );
      expect(
        screen.queryByRole('navigation', { name: 'Review queues' }),
      ).toBeNull();
      expect(fetch).toHaveBeenCalledTimes(1);
    },
  );

  test('signed out, an item is the not-found page too, decided by the server', async () => {
    session.isAuthenticated = false;
    api({});
    const view = mount('claims', claimId);
    await waitFor(() =>
      expect(
        view.container.querySelector('[data-system-page="not-found"]'),
      ).toBeInTheDocument(),
    );
    expect(screen.queryByText(claim.name)).toBeNull();
  });

  test('/review opens the first queue with something waiting, else Claims', async () => {
    api({ '/entity-review/queues': { ...counts, claims: 0, total: 4 } });
    const first = mount();
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith('/review/disputes'),
    );
    first.unmount();
    api({
      '/entity-review/queues': {
        claims: 0,
        disputes: 0,
        changes: 0,
        plutus: 0,
        total: 0,
      },
    });
    mount();
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith('/review/claims'),
    );
  });

  test('the column lists the queues with their counts in each link’s name', async () => {
    api({
      '/entity-review/queues': counts,
      '/entity-review/claims': page([claim]),
    });
    mount('claims');
    const nav = await screen.findByRole('navigation', {
      name: 'Review queues',
    });
    const link = within(nav).getByRole('link', { name: 'Claims, 4 waiting' });
    expect(link).toHaveAttribute('aria-current', 'page');
    expect(link).toHaveAttribute('href', '/en/review/claims');
    for (const name of [
      'Disputes, 2 waiting',
      'Changes waiting, 1 waiting',
      'Plutus scripts, 1 waiting',
      'Ties',
      'Entities',
    ])
      expect(within(nav).getByRole('link', { name })).not.toHaveAttribute(
        'aria-current',
      );
    expect(
      within(nav).getByRole('heading', { name: 'Waiting for you' }),
    ).toBeVisible();
    expect(within(nav).getByRole('heading', { name: 'Look up' })).toBeVisible();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Claims' }),
    ).toBeVisible();
    expect(
      screen.getByRole('combobox', { name: 'Choose a queue' }),
    ).toBeVisible();
  });

  test.each(['ties', 'entities'] as const)(
    '%s opens with a plain panel, claiming nothing waits',
    async (section) => {
      api({ '/entity-review/queues': counts });
      mount(section);
      expect(
        await screen.findByRole('heading', {
          level: 2,
          name: /not (reviewed here|built) yet/,
        }),
      ).toBeVisible();
      expect(screen.queryByText(/is waiting/)).toBeNull();
    },
  );
});

describe.each([
  [
    'claims',
    '/entity-review/claims',
    'No claim is waiting',
    'We could not load the claims',
  ],
  [
    'disputes',
    '/entity-review/disputes',
    'No dispute is waiting',
    'We could not load the disputes',
  ],
  [
    'changes',
    '/entity-review/details',
    'No change is waiting',
    'We could not load the changes waiting',
  ],
  [
    'plutus',
    '/entity-review/plutus',
    'No script is waiting',
    'We could not load the Plutus scripts',
  ],
] as const)('the %s list', (section, path, empty, failed) => {
  // Plutus scripts are one list of at most 100, not pages.
  const none = () => Response.json(section === 'plutus' ? [] : page([]));
  test('loading, nothing waiting, then could not load with Try again', async () => {
    let answer: () => Response = none;
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    api({
      '/entity-review/queues': counts,
      [path]: async () => {
        await gate;
        return answer();
      },
    });
    const first = mount(section);
    const loading = await screen.findByRole('status');
    expect(loading).toHaveTextContent('Loading…');
    expect(document.querySelectorAll('[data-skeleton]').length).toBeGreaterThan(
      0,
    );
    release();
    expect(await screen.findByRole('heading', { name: empty })).toBeVisible();
    answer = failure;
    first.unmount();
    mount(section);
    expect(await screen.findByRole('heading', { name: failed })).toBeVisible();
    answer = none;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: empty })).toBeVisible();
  });
});

describe('Claims (spec 18 section 5.1)', () => {
  test('the list: entity, claimant, email, sent and state, oldest first', async () => {
    api({
      '/entity-review/queues': counts,
      '/entity-review/claims': page([
        inReview,
        { ...unconfirmed, entity: openLedger },
      ]),
    });
    mount('claims');
    const table = await screen.findByRole('table', {
      name: 'Claims, oldest first',
    });
    const [, first, second] = within(table).getAllByRole('row');
    expect(
      within(first).getByRole('link', { name: 'Kijani Labs' }),
    ).toHaveAttribute('href', `/en/review/claims/${claimId}`);
    expect(first).toHaveTextContent('Company · not claimed');
    expect(first).toHaveTextContent('Amina OtienoOperations lead');
    expect(first).toHaveTextContent('Confirmed');
    expect(first).toHaveTextContent('3 Dec 2026');
    expect(first).toHaveTextContent('In review · you');
    expect(second).toHaveTextContent('Not confirmed');
    expect(second).toHaveTextContent('Waiting for the email');
    expect(second).toHaveTextContent('Already managed');
    expect(within(first).getAllByRole('link')).toHaveLength(1);
  });

  test('one open: Start review writes nothing and tells the claimant', async () => {
    let current = claim;
    const fetch = api({
      '/entity-review/queues': counts,
      [`/entity-review/claims/${claimId}`]: () => Response.json(current),
      [`POST /entity-review/claims/${claimId}/decide`]: () => {
        current = inReview;
        return Response.json({});
      },
    });
    mount('claims', claimId);
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Claim on Kijani Labs',
      }),
    ).toBeVisible();
    expect(document.title).toBe('Claim on Kijani Labs · Review · 1694.io');
    expect(writes().getByText('Nothing.')).toBeVisible();
    expect(
      writes().getByText(
        /^Your claim is being checked\. Started 5 December 2026\./,
      ),
    ).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Start review' }));
    expect(await screen.findByText('Review started')).toBeVisible();
    expect(posts(fetch)).toEqual([
      [`/entity-review/claims/${claimId}/decide`, { decision: 'start_review' }],
    ]);
    expect(
      await screen.findByRole('radiogroup', { name: 'Your decision' }),
    ).toBeVisible();
    expect(
      within(panel()).getByText('In review · started by you, 5 December 2026'),
    ).toBeVisible();
  });

  test('Start review stays busy until the claim is read back, so it is sent once', async () => {
    let current = claim;
    let readBack: (() => void) | undefined;
    const fetch = api({
      '/entity-review/queues': counts,
      [`/entity-review/claims/${claimId}`]: () =>
        current === claim
          ? Response.json(current)
          : new Promise<Response>((resolve) => {
              readBack = () => resolve(Response.json(current));
            }),
      [`POST /entity-review/claims/${claimId}/decide`]: () => {
        current = inReview;
        return Response.json({});
      },
    });
    mount('claims', claimId);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Start review' }),
    );
    expect(await screen.findByText('Review started')).toBeVisible();
    await waitFor(() => expect(readBack).toBeDefined());
    fireEvent.click(within(panel()).getByRole('button', { name: /Saving…/ }));
    expect(posts(fetch)).toHaveLength(1);
    readBack?.();
    expect(
      await screen.findByRole('radiogroup', { name: 'Your decision' }),
    ).toBeVisible();
    expect(posts(fetch)).toHaveLength(1);
  });

  test('declining with no reason sends nothing, moves to the alert and marks the field', async () => {
    const fetch = api({
      '/entity-review/queues': counts,
      [`/entity-review/claims/${claimId}`]: inReview,
    });
    mount('claims', claimId);
    fireEvent.click(await screen.findByRole('radio', { name: 'Decline' }));
    expect(
      writes().getByText(/^Nothing\. A declined claim is never public/),
    ).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Save decision' }));
    const alert = await screen.findByText('Write a reason before you decline');
    await waitFor(() =>
      expect(noticeOf('Write a reason before you decline')).toHaveFocus(),
    );
    expect(alert).toBeVisible();
    const field = screen.getByRole('textbox', {
      name: 'Reason (the claimant reads it)',
    });
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveAccessibleDescription(
      'Write the reason. The claimant reads it.',
    );
    fireEvent.click(screen.getByRole('link', { name: 'Go to the field' }));
    expect(field).toHaveFocus();
    expect(posts(fetch)).toEqual([]);
    fireEvent.input(field, {
      target: { value: 'The code is not on the page.' },
    });
    expect(
      writes().getByText(
        /The reason, in the reviewer’s words: “The code is not on the page\.”/,
      ),
    ).toBeVisible();
  });

  test('could not save keeps the choice and the reason; then decided, with the next claim', async () => {
    let attempt = 0;
    let current = inReview;
    const fetch = api({
      '/entity-review/queues': counts,
      [`/entity-review/claims/${claimId}`]: () => Response.json(current),
      '/entity-review/claims': page([
        current,
        { ...unconfirmed, entity: openLedger },
      ]),
      [`POST /entity-review/claims/${claimId}/decide`]: () => {
        if (!attempt++) return failure();
        current = {
          ...inReview,
          state: 'approved',
          queueState: null,
          decidedAt: '2026-12-05T12:00:00Z',
        };
        return Response.json({});
      },
    });
    mount('claims', claimId);
    fireEvent.click(await screen.findByRole('radio', { name: 'Approve' }));
    expect(
      writes().getByText(
        '5 December 2026 · Claim approved: the profile is managed by the entity · By Lido Nation',
      ),
    ).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Save decision' }));
    expect(
      await screen.findByText('Your decision was not saved'),
    ).toBeVisible();
    expect(screen.getByRole('radio', { name: 'Approve' })).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Save decision' }));
    expect(await screen.findByText('Claim approved')).toBeVisible();
    await waitFor(() => expect(noticeOf('Claim approved')).toHaveFocus());
    expect(
      within(panel()).getByRole('heading', { name: 'Decision' }),
    ).toBeVisible();
    expect(
      within(panel()).getByText('Approved by you, 5 December 2026'),
    ).toBeVisible();
    expect(
      within(panel()).getByText(
        /Claim approved: the profile is managed by the entity/,
      ),
    ).toBeVisible();
    expect(
      await within(panel()).findByRole('link', {
        name: 'Next claim: Open Ledger Tools',
      }),
    ).toHaveAttribute('href', `/en/review/claims/${otherClaimId}`);
    expect(posts(fetch)).toHaveLength(2);
  });

  test('a saved decision stands when the claim cannot be read back', async () => {
    let reads = 0;
    const fetch = api({
      '/entity-review/queues': counts,
      [`/entity-review/claims/${claimId}`]: () =>
        reads++ ? failure() : Response.json(inReview),
      '/entity-review/claims': page([]),
      [`POST /entity-review/claims/${claimId}/decide`]: {},
    });
    mount('claims', claimId);
    fireEvent.click(await screen.findByRole('radio', { name: 'Approve' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save decision' }));
    expect(await screen.findByText('Claim approved')).toBeVisible();
    await waitFor(() => expect(reads).toBeGreaterThanOrEqual(2));
    expect(
      within(panel()).getByRole('heading', { name: 'Decision' }),
    ).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Save decision' })).toBeNull();
    expect(posts(fetch)).toHaveLength(1);
  });

  test('a claim moved by someone else says so and offers Reload, not a resend', async () => {
    const fetch = api({
      '/entity-review/queues': counts,
      [`/entity-review/claims/${claimId}`]: inReview,
      [`POST /entity-review/claims/${claimId}/decide`]: new Response(null, {
        status: 409,
      }),
    });
    mount('claims', claimId);
    fireEvent.click(await screen.findByRole('radio', { name: 'Approve' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save decision' }));
    expect(await screen.findByText('This claim has moved on')).toBeVisible();
    expect(
      screen.getByRole('button', { name: 'Save decision' }),
    ).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Reload' })).toBeVisible();
    expect(posts(fetch)).toHaveLength(1);
  });

  test('an unconfirmed email can be read but not decided', async () => {
    const fetch = api({
      '/entity-review/queues': counts,
      [`/entity-review/claims/${otherClaimId}`]: unconfirmed,
    });
    mount('claims', otherClaimId);
    expect(
      await screen.findByText(
        /You can decide once the claimant confirms the email address\./,
      ),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'Approve' })).toBeDisabled();
    expect(screen.queryByRole('radio')).toBeNull();
    expect(
      screen.getByText(
        'Not confirmed · link sent 4 Dec 2026, expires 5 Dec 2026',
      ),
    ).toBeVisible();
    expect(
      screen.getByText(unconfirmed.code, { selector: 'code' }),
    ).toBeVisible();
    expect(posts(fetch)).toEqual([]);
  });

  test('a profile that already has a manager is warned about, and approval records a second manager', async () => {
    api({
      '/entity-review/queues': counts,
      [`/entity-review/claims/${claimId}`]: { ...inReview, entity: openLedger },
    });
    mount('claims', claimId);
    expect(
      await screen.findByText('This profile already has a manager'),
    ).toBeVisible();
    fireEvent.click(screen.getByRole('radio', { name: 'Approve' }));
    expect(
      screen.getByRole('radio', { name: 'Approve' }),
    ).toHaveAccessibleDescription(
      'Amina Otieno also manages the profile from now on.',
    );
    expect(
      writes().getByText(
        '5 December 2026 · A second manager was approved · By Lido Nation',
      ),
    ).toBeVisible();
    expect(writes().getByText('The first manager is told')).toBeVisible();
  });
});

describe('Disputes (spec 18 section 5.2)', () => {
  test('the list: about, entity, raised by, sent and state', async () => {
    api({
      '/entity-review/queues': counts,
      '/entity-review/disputes': { data: [dispute], page: 1, pageSize: 24 },
    });
    mount('disputes');
    const table = await screen.findByRole('table', {
      name: 'Disputes, oldest first',
    });
    const row = within(table).getAllByRole('row')[1];
    expect(
      within(row).getByRole('link', {
        name: 'A linked wallet should not be here',
      }),
    ).toHaveAttribute('href', `/en/review/disputes/${disputeId}`);
    expect(row).toHaveTextContent('Kijani Labs');
    expect(row).toHaveTextContent('reader@example.org');
    expect(row).toHaveTextContent('2 Dec 2026');
    expect(row).toHaveTextContent('New');
  });

  test('a later page that comes back empty says nothing more is waiting', async () => {
    const full = Array.from({ length: 24 }, (_, n) => ({
      ...dispute,
      reference: `dsp_e3ea8a39-9267-4727-8cb3-d5d74a95fb${n.toString(16).padStart(2, '0')}`,
    }));
    let read = 0;
    api({
      '/entity-review/queues': counts,
      '/entity-review/disputes': () =>
        Response.json({ data: read++ ? [] : full, page: read, pageSize: 24 }),
    });
    mount('disputes');
    await screen.findByRole('table', { name: 'Disputes, oldest first' });
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(
      await screen.findByRole('heading', { name: 'Nothing more is waiting' }),
    ).toBeVisible();
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeEnabled();
  });

  test('no words, then could not save keeping them, then closed with a change', async () => {
    let attempt = 0;
    let current = dispute;
    const fetch = api({
      '/entity-review/queues': counts,
      [`/entity-review/disputes/${disputeId}`]: () => Response.json(current),
      [`POST /entity-review/disputes/${disputeId}/close`]: () => {
        if (!attempt++) return failure();
        current = {
          ...dispute,
          state: 'closed',
          changed: true,
          closedAt: '2026-12-05T12:00:00Z',
          outcome: 'We revoked the link.',
        };
        return Response.json({});
      },
    });
    mount('disputes', disputeId);
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Dispute about Kijani Labs',
      }),
    ).toBeVisible();
    expect(screen.getByText(/another author's action/)).toBeVisible();
    expect(
      screen.getByRole('link', { name: 'Open Kijani Labs in Entities' }),
    ).toHaveAttribute('href', '/en/review/entities/kijani-labs');
    fireEvent.click(
      screen.getByRole('radio', { name: 'Closed with a change' }),
    );
    expect(
      writes().getByText(/^Nothing\. A dispute is never public/),
    ).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Save decision' }));
    expect(await screen.findByText('Write a reason first')).toBeVisible();
    expect(posts(fetch)).toEqual([]);
    const words = screen.getByRole('textbox', {
      name: 'What you changed, or why not (the person who raised it reads it)',
    });
    fireEvent.input(words, { target: { value: '  We revoked the link.\n' } });
    expect(
      writes().getByText(
        'Your dispute about Kijani Labs was closed on 5 December 2026. What changed: “We revoked the link.”.',
      ),
    ).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Save decision' }));
    expect(
      await screen.findByText('Your decision was not saved'),
    ).toBeVisible();
    expect(words).toHaveValue('  We revoked the link.\n');
    fireEvent.click(screen.getByRole('button', { name: 'Save decision' }));
    expect(await screen.findByText('Dispute closed')).toBeVisible();
    expect(
      within(panel()).getByText('Closed with a change by you, 5 December 2026'),
    ).toBeVisible();
    expect(posts(fetch)[1]).toEqual([
      `/entity-review/disputes/${disputeId}/close`,
      { changed: true, words: 'We revoked the link.' },
    ]);
  });
});

describe('Changes waiting (spec 18 section 5.3)', () => {
  const [name, website, logo] = changes.changes;
  test('the list: one item per entity, what changed, asked by a manager', async () => {
    api({
      '/entity-review/queues': counts,
      '/entity-review/details': page([changes]),
    });
    mount('changes');
    const table = await screen.findByRole('table', {
      name: 'Changes waiting, oldest first',
    });
    const row = within(table).getAllByRole('row')[1];
    expect(
      within(row).getByRole('link', { name: 'Kijani Labs' }),
    ).toHaveAttribute('href', '/en/review/changes/kijani-labs');
    expect(row).toHaveTextContent('Name, website and logo');
    expect(row).toHaveTextContent('A manager');
    expect(row).toHaveTextContent('Waiting');
  });

  test('every change must be decided, and each refusal needs a reason, before anything is sent', async () => {
    const fetch = api({
      '/entity-review/queues': counts,
      '/entity-review/details': page([changes]),
    });
    mount('changes', 'kijani-labs');
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Changes to Kijani Labs',
      }),
    ).toBeVisible();
    expect(
      screen.getByText(
        /The new domain is not the one the claim was checked against/,
      ),
    ).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Save decisions' }));
    expect(await screen.findByText('Decide every change')).toBeVisible();
    await waitFor(() => expect(noticeOf('Decide every change')).toHaveFocus());
    expect(posts(fetch)).toEqual([]);
  });

  test('three changes are saved in one request; a failure keeps every choice and reason', async () => {
    let attempt = 0;
    const fetch = api({
      '/entity-review/queues': counts,
      '/entity-review/details': () =>
        Response.json(page(attempt > 1 ? [] : [changes])),
      'POST /entity-review/details/entities/ent_kijani/decisions': () =>
        attempt++ ? Response.json({ decided: 3 }) : failure(),
    });
    mount('changes', 'kijani-labs');
    const group = async (label: string) =>
      within(await screen.findByRole('radiogroup', { name: label }));
    fireEvent.click(
      (await group('Your decision on the name')).getByRole('radio', {
        name: 'Approve',
      }),
    );
    fireEvent.click(
      (await group('Your decision on the website')).getByRole('radio', {
        name: 'Refuse',
      }),
    );
    fireEvent.click(
      (await group('Your decision on the logo')).getByRole('radio', {
        name: 'Approve',
      }),
    );
    expect(
      within(panel()).getByText('2 to approve, 1 to refuse'),
    ).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Save decisions' }));
    expect(await screen.findByText('One refusal has no reason')).toBeVisible();
    expect(
      screen.getByRole('textbox', { name: 'Reason (the manager reads it)' }),
    ).toHaveAccessibleDescription(
      'Write the reason. The manager reads it under the field.',
    );
    fireEvent.input(
      screen.getByRole('textbox', { name: 'Reason (the manager reads it)' }),
      {
        target: { value: 'Write to us from kijanilabs.example.' },
      },
    );
    expect(
      writes().getByText(
        '5 December 2026 · Name changed from “Kijani Labs” to “Kijani Labs Ltd” · By The entity',
      ),
    ).toBeVisible();
    expect(
      writes().getByText('5 December 2026 · Logo added · By The entity'),
    ).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Save decisions' }));
    expect(
      await screen.findByText('Your decisions were not saved'),
    ).toBeVisible();
    expect(
      (await group('Your decision on the website')).getByRole('radio', {
        name: 'Refuse',
      }),
    ).toBeChecked();
    expect(
      screen.getByRole('textbox', { name: 'Reason (the manager reads it)' }),
    ).toHaveValue('Write to us from kijanilabs.example.');
    fireEvent.click(screen.getByRole('button', { name: 'Save decisions' }));
    expect(await screen.findByText('Decisions saved')).toBeVisible();
    expect(
      screen.getByText(
        'Name and logo show on the profile now and are in the Record. The manager was told about all 3.',
      ),
    ).toBeVisible();
    expect(
      within(panel()).getByText('Decided by you, 5 December 2026'),
    ).toBeVisible();
    const saves = posts(fetch);
    expect(saves).toHaveLength(2);
    expect(saves[1]).toEqual([
      '/entity-review/details/entities/ent_kijani/decisions',
      {
        changes: [
          { id: name.id, decision: 'approve' },
          {
            id: website.id,
            decision: 'refuse',
            reason: 'Write to us from kijanilabs.example.',
          },
          { id: logo.id, decision: 'approve' },
        ],
      },
    ]);
    expect(screen.getAllByText('Approved')).toHaveLength(2);
    expect(
      screen.getByText('Reason: “Write to us from kijanilabs.example.”'),
    ).toBeVisible();
  });

  test('a logo is read once, as a file, and shown from that file', async () => {
    const fetch = api({
      '/entity-review/queues': counts,
      '/entity-review/details': () => Response.json(page([changes])),
      '/entity-logos/9f1d': () => new Promise<Response>(() => {}),
    });
    mount('changes', 'kijani-labs');
    const card = await screen.findByRole('article', { name: 'Logo' });
    expect(
      within(card).getByText('Reading its type and size…', { exact: false }),
    ).toBeVisible();
    expect(within(card).queryByRole('img')).toBeNull();
    const logoReads = fetch.mock.calls.filter(([url]) =>
      String(url).endsWith('/entity-logos/9f1d'),
    );
    expect(logoReads).toHaveLength(1);
    expect(logoReads[0][1]).toMatchObject({ credentials: 'include' });
  });

  test('an entity with nothing waiting says so', async () => {
    api({
      '/entity-review/queues': counts,
      '/entity-review/details': page([]),
    });
    mount('changes', 'kijani-labs');
    expect(
      await screen.findByRole('heading', {
        name: 'Nothing of this entity is waiting',
      }),
    ).toBeVisible();
  });
});

describe('Plutus scripts (spec 18 section 5.4)', () => {
  const item = `/entity-review/plutus/${plutusId}`;
  const decision = `POST ${item}/decision`;
  test('the list: entity, action, return address, sent and state, with what to check above it', async () => {
    api({
      '/entity-review/queues': counts,
      '/entity-review/plutus': [plutus],
    });
    mount('plutus');
    const table = await screen.findByRole('table', {
      name: 'Plutus scripts, oldest first',
    });
    expect(
      screen.getByText(
        'The deposit of these actions returns to a script address. The transaction was found on chain, but only a person can tell whether the script lets the entity, and only the entity, spend from it. Publish the link or refuse it.',
      ),
    ).toBeVisible();
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent),
    ).toEqual(['Entity', 'Action', 'Return address', 'Sent', 'State']);
    const row = within(table).getAllByRole('row')[1];
    expect(
      within(row).getByRole('link', { name: 'Open Ledger Tools' }),
    ).toHaveAttribute('href', `/en/review/plutus/${plutusId}`);
    expect(row).toHaveTextContent(plutus.action.title!);
    expect(row).toHaveTextContent('stake17q9xk…pl0m4c2'.slice(0, 11));
    expect(row).toHaveTextContent('3 Dec 2026');
    expect(row).toHaveTextContent('Waiting');
  });

  test('one open: the action, the transaction, the script and the three lines to check', async () => {
    api({ '/entity-review/queues': counts, [item]: plutus });
    mount('plutus', plutusId);
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Plutus script: Open Ledger Tools',
      }),
    ).toBeVisible();
    expect(
      screen.getByText('Open Ledger Tools · Sent 3 December 2026'),
    ).toBeVisible();
    expect(
      screen.getByText('A script address: no key can sign a message for it.'),
    ).toBeVisible();
    expect(
      screen.getByText('block 11,482,906 · position 3 · 3 Dec 2026, 14:08 UTC'),
    ).toBeVisible();
    expect(
      screen.getByText(`${plutus.script.hash} · Plutus V3 · 2,184 bytes`),
    ).toBeVisible();
    const metadata = screen.getByText(
      /"nonce": "041608b12596a19178d9434cf1a2c4bc"/,
    );
    expect(metadata.textContent).toBe(
      JSON.stringify(plutus.transaction.metadata, null, 2),
    );
    expect(
      screen.getByRole('region', { name: 'The script’s CBOR, as on chain' }),
    ).toHaveTextContent(plutus.script.cbor);
    expect(
      screen.getByRole('link', { name: /View the script on the explorer/ }),
    ).toHaveAttribute('href', plutus.script.explorerUrl);
    const checks = within(
      screen.getByRole('region', { name: 'What to check' }),
    ).getAllByRole('listitem');
    expect(checks.map((line) => line.textContent)).toEqual([
      'The script lets the entity’s own key, and no other, spend from the return address.',
      'The transaction spends from that address, or is signed as the script requires.',
      'The metadata names this action and the challenge issued to the manager.',
    ]);
    expect(within(panel()).getByText('Waiting')).toBeVisible();
    expect(
      within(panel()).getByText('Choose a decision to see what it writes.'),
    ).toBeVisible();
  });

  test('refusing with no reason sends nothing, moves to the alert and marks the field', async () => {
    const fetch = api({ '/entity-review/queues': counts, [item]: plutus });
    mount('plutus', plutusId);
    fireEvent.click(await screen.findByRole('radio', { name: /^Refuse/ }));
    expect(
      writes().getByText('Nothing. A refused link is never public.'),
    ).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Save decision' }));
    const alert = noticeOf('Write a reason first');
    await waitFor(() => expect(alert).toHaveFocus());
    expect(alert).toHaveTextContent(
      'Write why you refuse. The manager reads it on Linked wallets.',
    );
    const field = screen.getByRole('textbox', {
      name: 'Reason, if you refuse (the manager reads it)',
    });
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(posts(fetch)).toEqual([]);
  });

  test('could not save keeps the choice and the reason; then refused with the reason trimmed, with the next script', async () => {
    let attempt = 0;
    const fetch = api({
      '/entity-review/queues': counts,
      [item]: plutus,
      [decision]: () =>
        attempt++
          ? Response.json({ id: plutusId, decision: 'refused' })
          : failure(),
      '/entity-review/plutus': [
        plutus,
        {
          ...plutus,
          id: otherPlutusId,
          entity: { ...plutus.entity, name: 'Kijani Labs' },
        },
      ],
    });
    mount('plutus', plutusId);
    fireEvent.click(await screen.findByRole('radio', { name: /^Refuse/ }));
    const field = screen.getByRole('textbox', {
      name: 'Reason, if you refuse (the manager reads it)',
    });
    fireEvent.input(field, {
      target: { value: '  The script also lets a second key spend.\n' },
    });
    expect(
      writes().getByText(
        'Proof failed. The reason, in the reviewer’s words: “The script also lets a second key spend.”.',
      ),
    ).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Save decision' }));
    expect(
      await screen.findByText('Your decision was not saved'),
    ).toBeVisible();
    expect(screen.getByRole('radio', { name: /^Refuse/ })).toBeChecked();
    expect(field).toHaveValue('  The script also lets a second key spend.\n');
    fireEvent.click(screen.getByRole('button', { name: 'Save decision' }));
    expect(await screen.findByText('Link refused')).toBeVisible();
    expect(
      within(panel()).getByText('Refused by you, 5 December 2026'),
    ).toBeVisible();
    expect(
      await within(panel()).findByRole('link', {
        name: 'Next script: Kijani Labs',
      }),
    ).toHaveAttribute('href', `/en/review/plutus/${otherPlutusId}`);
    expect(posts(fetch)).toEqual([
      [
        `${item}/decision`,
        {
          decision: 'refuse',
          reason: 'The script also lets a second key spend.',
        },
      ],
      [
        `${item}/decision`,
        {
          decision: 'refuse',
          reason: 'The script also lets a second key spend.',
        },
      ],
    ]);
  });

  test('publishing writes the exact Record entry and tells the manager; decided, back to the queue', async () => {
    const fetch = api({
      '/entity-review/queues': counts,
      [item]: plutus,
      [decision]: { id: plutusId, decision: 'published' },
      '/entity-review/plutus': [plutus],
    });
    mount('plutus', plutusId);
    fireEvent.click(
      await screen.findByRole('radio', { name: /^Publish the link/ }),
    );
    const entry = `5 December 2026 · Wallet linked: ${plutus.action.stakeAddress} controls the address the deposit of “${plutus.action.title}” returns to · proved by a transaction, checked by a person · By The entity`;
    expect(writes().getByText(entry)).toBeVisible();
    expect(
      writes().getByText('Your link was published on 5 December 2026.'),
    ).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Save decision' }));
    const done = await screen.findByText('Link published');
    await waitFor(() =>
      expect(done.closest('[data-review-notice]')).toHaveFocus(),
    );
    expect(
      screen.getByText(
        'Open Ledger Tools shows the link now, and the Record lists it. The manager was told.',
      ),
    ).toBeVisible();
    expect(
      within(panel()).getByText('Published by you, 5 December 2026'),
    ).toBeVisible();
    expect(
      await within(panel()).findByRole('link', { name: 'Back to the queue' }),
    ).toHaveAttribute('href', '/en/review/plutus');
    expect(posts(fetch)).toEqual([
      [`${item}/decision`, { decision: 'publish' }],
    ]);
  });

  test('a link someone else decided says so and sends nothing again; a decided address says it is no longer waiting', async () => {
    const fetch = api({
      '/entity-review/queues': counts,
      [item]: plutus,
      [decision]: () => new Response(null, { status: 409 }),
    });
    const view = mount('plutus', plutusId);
    fireEvent.click(
      await screen.findByRole('radio', { name: /^Publish the link/ }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save decision' }));
    expect(
      await screen.findByText('This link is already decided'),
    ).toBeVisible();
    expect(
      screen.getByRole('button', { name: 'Save decision' }),
    ).toBeDisabled();
    expect(posts(fetch)).toHaveLength(1);
    view.unmount();
    api({ '/entity-review/queues': counts });
    mount('plutus', plutusId);
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'This script is no longer waiting',
      }),
    ).toBeVisible();
    expect(screen.queryByText('Page not found')).toBeNull();
  });
});

test('a queue and an item have no axe violations, with one h1 each', async () => {
  api({
    '/entity-review/queues': counts,
    '/entity-review/claims': page([inReview]),
    [`/entity-review/claims/${claimId}`]: inReview,
  });
  const list = mount('claims');
  await screen.findByRole('table', { name: 'Claims, oldest first' });
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  await expectNoAxeViolations(list.container);
  list.unmount();
  const item = mount('claims', claimId);
  fireEvent.click(await screen.findByRole('radio', { name: 'Decline' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save decision' }));
  await screen.findByText('Write a reason before you decline');
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  await expectNoAxeViolations(item.container);
  item.unmount();
  api({
    '/entity-review/queues': counts,
    [`/entity-review/plutus/${plutusId}`]: plutus,
  });
  const script = mount('plutus', plutusId);
  fireEvent.click(await screen.findByRole('radio', { name: /^Refuse/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Save decision' }));
  await screen.findByText('Write a reason first');
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  await expectNoAxeViolations(script.container);
});

test('pins the supplied survey and reports mapping rejection', async () => {
  const fetch = api({
    '/entity-review/queues': counts,
    'POST /entity-review/action-surveys/pin': new Response(null, {
      status: 422,
    }),
  });
  mount('action-surveys');
  fireEvent.change(
    await screen.findByRole('textbox', { name: 'Governance action reference' }),
    { target: { value: `${'a'.repeat(64)}#0` } },
  );
  fireEvent.change(screen.getByRole('textbox', { name: 'Survey reference' }), {
    target: { value: `${'b'.repeat(64)}#2` },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Pin survey' }));
  await screen.findByText(/This survey cannot be pinned/);
  expect(posts(fetch)).toEqual([
    [
      '/entity-review/action-surveys/pin',
      {
        action: `${'a'.repeat(64)}#0`,
        survey: { txHash: 'b'.repeat(64), index: 2 },
      },
    ],
  ]);
});

test('confirms a saved pin and reports a closed window', async () => {
  let saved = false;
  const fetch = api({
    '/entity-review/queues': counts,
    'POST /entity-review/action-surveys/pin': () => {
      if (saved) return new Response(null, { status: 409 });
      saved = true;
      return Response.json({ pinned: { txHash: 'b'.repeat(64), index: 2 } });
    },
  });
  mount('action-surveys');
  fireEvent.change(
    await screen.findByRole('textbox', { name: 'Governance action reference' }),
    { target: { value: ` ${'A'.repeat(64)}#0 ` } },
  );
  fireEvent.change(screen.getByRole('textbox', { name: 'Survey reference' }), {
    target: { value: `${'b'.repeat(64)}#2` },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Pin survey' }));
  await screen.findByText(/Fallback survey pinned/);
  expect(posts(fetch)[0]?.[1]).toMatchObject({ action: `${'a'.repeat(64)}#0` });
  fireEvent.click(screen.getByRole('button', { name: 'Pin survey' }));
  await screen.findByText('The six-hour pin window has closed.');
});
