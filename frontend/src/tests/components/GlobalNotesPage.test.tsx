import { bech32 } from 'bech32';
import {
  act,
  fireEvent,
  render,
  screen,
  within,
  waitFor,
} from '@testing-library/react';
import { Activity, StrictMode } from 'react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, expect, test, vi } from 'vitest';
import { createAgent } from '@ui-sdk/react/agent';
import NotesPage, {
  GlobalNotesContent,
} from '@/components/dreps/notes/NotesPage';
import type { ReadableGlobalNotes } from '@/services/requests/globalNotes.contract';
import { noteCard } from '../fixtures/profileNotes';
import en from '../../../messages/en.json';
import { expectNoAxeViolations } from './ui/helpers';
const controls = vi.hoisted(() => ({
  authenticated: false,
  generation: null as number | null,
  ownership: 'visitor',
  session: vi.fn(),
  endSession: vi.fn(),
  fetch: vi.fn(),
  signIn: vi.fn(),
  handle: null as string | null,
}));
vi.mock('@/hooks/useVisibleAdaHandle', () => ({
  useVisibleAdaHandle: (id: string | null) => ({
    ref: () => {},
    result: id && controls.handle ? { handle: controls.handle } : null,
    status: 'settled',
  }),
}));
vi.mock('@/context/authContext', () => ({
  useAuth: () => ({
    isAuthenticated: controls.authenticated,
    isAuthenticating: false,
    accountInfo: {
      stakeKey: 'stake_reader',
      dRepInfo: { dRepIdBech32: 'drep_ada' },
    },
    requestSignIn: controls.signIn,
  }),
}));
vi.mock('@/services/requests/authSession', () => ({
  getAuthSession: controls.session,
}));
vi.mock('@/auth/sessionState', () => ({
  sessionGeneration: () => controls.generation,
  endSession: controls.endSession,
}));
vi.mock('@/hooks/useProfileOwnership', () => ({
  useProfileOwnership: () => ({ state: controls.ownership }),
}));
vi.mock('@/services/requests/readGlobalNotesPage', () => ({
  readGlobalNotesPage: controls.fetch,
}));
const opening = (): ReadableGlobalNotes => ({
  notes: [7, 6].map((id) => ({
    ...noteCard(id),
    publishedAt: '2026-10-03T00:00:00.000Z',
    updatedAt: '2026-10-03T00:00:00.000Z',
    author: {
      drepId: 1,
      voterId: 'drep_ada',
      displayName: id === 7 ? 'Ada Lovelace' : '',
      imageUrl: null,
    },
    viewerReactions: [],
  })),
  total: 2,
  page: 1,
  pageSize: 10,
  totalPages: 1,
  hasMore: false,
  nextCursor: null,
  delegationCheckFailed: false,
  readerScope: 'a'.repeat(64),
});
function wrap(ui: React.ReactNode) {
  return (
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={en}>
      {ui}
    </NextIntlClientProvider>
  );
}
function view(
  props: Partial<React.ComponentProps<typeof GlobalNotesContent>> = {},
) {
  return wrap(
    <GlobalNotesContent
      list={opening()}
      failed={false}
      signedIn={false}
      ownerConfirmed={false}
      onRetry={controls.fetch}
      onSignIn={controls.signIn}
      {...props}
    />,
  );
}
afterEach(() => {
  controls.authenticated = false;
  controls.generation = null;
  controls.ownership = 'visitor';
  controls.handle = null;
  window.history.replaceState(null, '', '/');
  vi.resetAllMocks();
});
test('global frame has exact source/reader copy, one h1, readable count and canonical author/title/read links with ID fallback', async () => {
  const { container } = render(view());
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  expect(
    screen.getByText(
      'Notes written by DReps on 1694.io. They are not on chain.',
    ),
  ).toBeInTheDocument();
  expect(
    screen.getByText(
      'Some notes may be shared with delegators only. Sign in to see the ones shared with you.',
    ),
  ).toBeInTheDocument();
  expect(screen.getByText('Showing 2 of 2')).toBeInTheDocument();
  const cards = screen.getAllByRole('article');
  expect(cards).toHaveLength(2);
  expect(
    within(cards[0]).getByRole('link', { name: /Ada Lovelace/ }),
  ).toHaveAttribute('href', '/en/dreps/drep_ada/notes');
  expect(
    within(cards[1]).getByRole('link', { name: 'drep_ada' }),
  ).toHaveAttribute('href', '/en/dreps/drep_ada/notes');
  expect(
    within(cards[0]).getByRole('link', { name: 'Note 7' }),
  ).toHaveAttribute('href', '/en/dreps/drep_ada/notes/7');
  expect(
    within(cards[0]).getByRole('link', { name: /Read note/ }),
  ).toHaveAttribute('href', '/en/dreps/drep_ada/notes/7');
  for (const name of [
    /Edit/,
    /Delete/,
    /vote rationale/,
    /About notes/,
    /Notes in numbers/,
    /Write a note/,
    /Show older notes/,
  ])
    expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
  expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
  await expectNoAxeViolations(container);
});
test('a card shows an edit date only for an edit made after the note was shared', () => {
  const list = opening();
  list.notes[0].editedAt = list.notes[0].publishedAt;
  list.notes[1].editedAt = '2026-10-05T00:00:00.000Z';
  render(view({ list }));
  const [shared, edited] = screen.getAllByRole('article');
  expect(within(shared).queryByText(/Edited/)).not.toBeInTheDocument();
  expect(within(edited).getByText(/Edited/)).toHaveTextContent('Oct 5, 2026');
});
test('an unnamed DRep handle is outside the unchanged profile link', () => {
  controls.handle = 'ada@drep';
  const data = opening();
  const id = bech32.encode(
    'drep',
    bech32.toWords(new Uint8Array(28).fill(1)),
    200,
  );
  data.notes[1].author.voterId = id;
  data.notes[1].author.displayName = id;
  render(view({ list: data }));
  const card = screen.getAllByRole('article')[1];
  const chip = within(card).getByText('ADA Handle $ada@drep');
  const link = within(card).getByRole('link', { name: id });
  expect(link).toHaveAttribute('href', `/en/dreps/${id}/notes`);
  expect(link).not.toContainElement(chip);
});
test('signed-in sentence is the same for every signed-in reader; only a confirmed claimed owner has Write a note', () => {
  const { rerender } = render(view({ signedIn: true }));
  expect(
    screen.getByText(
      'Notes shared with delegators only are shown and counted here only for the DReps you delegate to. They are marked.',
    ),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Sign in' }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole('link', { name: 'Write a note' }),
  ).not.toBeInTheDocument();
  rerender(view({ signedIn: true, ownerConfirmed: true }));
  expect(screen.getByRole('link', { name: 'Write a note' })).toHaveAttribute(
    'href',
    '/en/dreps/workflow/notes/new',
  );
  const data = opening();
  data.notes[0].sharing = 'myself';
  data.notes[1].sharing = 'delegators';
  rerender(view({ list: data, signedIn: true, ownerConfirmed: true }));
  expect(screen.getByText('Only you')).toBeInTheDocument();
  expect(
    screen.getByText(
      'Only you can see this note, so nobody can respond to it.',
    ),
  ).toBeInTheDocument();
  expect(screen.getByText('Delegators only')).toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: /Edit|Delete|rationale/ }),
  ).not.toBeInTheDocument();
});
test('loading has no fabricated total, empty and error copy are exact; controls have actionable names', async () => {
  const { rerender } = render(view({ list: null }));
  expect(screen.getByRole('status')).toHaveTextContent('Loading notes');
  expect(screen.queryByText(/Showing/)).not.toBeInTheDocument();
  const empty = { ...opening(), notes: [], total: 0, totalPages: 0 };
  rerender(view({ list: empty }));
  expect(screen.getByText('No notes yet')).toBeInTheDocument();
  expect(
    screen.getByText('There are no notes you can read yet. Come back later.'),
  ).toBeInTheDocument();
  rerender(view({ list: null, failed: true }));
  expect(screen.getByText('We could not load the notes')).toBeInTheDocument();
  expect(screen.queryByText(/Showing/)).not.toBeInTheDocument();
  const agent = createAgent();
  const result = await agent.act({
    steps: [{ ref: 'Try again', action: 'press' }],
  });
  expect(result.ok, result.error?.message).toBe(true);
  expect(controls.fetch).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  expect(controls.signIn).toHaveBeenCalledOnce();
});
test('initial error retries the first page; ownership checking hides Write; old session responses cannot replace a new reader', async () => {
  controls.fetch
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValue(opening());
  const { rerender } = render(wrap(<NotesPage opening={null} />));
  await screen.findByText('We could not load the notes');
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await screen.findByText('Showing 2 of 2');
  controls.authenticated = true;
  controls.session.mockResolvedValue({
    stakeKey: 'stake_reader',
    expiresAt: '2099-01-01T00:00:00Z',
  });
  controls.generation = 1;
  controls.ownership = 'checking';
  let finish: (value: ReadableGlobalNotes) => void = () => {};
  controls.fetch.mockImplementationOnce(
    () =>
      new Promise<ReadableGlobalNotes>((resolve) => {
        finish = resolve;
      }),
  );
  rerender(wrap(<NotesPage opening={opening()} />));
  expect(
    screen.queryByRole('link', { name: 'Write a note' }),
  ).not.toBeInTheDocument();
  controls.authenticated = false;
  controls.generation = null;
  rerender(wrap(<NotesPage opening={opening()} />));
  const privateData = opening();
  privateData.notes[0].title = 'OLD_PRIVATE_TITLE';
  privateData.notes[0].sharing = 'myself';
  await act(async () => finish(privateData));
  await waitFor(() =>
    expect(screen.queryByText('OLD_PRIVATE_TITLE')).not.toBeInTheDocument(),
  );
});

test('anonymous reader keeps the server-rendered first page without a duplicate browser read', async () => {
  controls.fetch.mockRejectedValue(new Error('offline'));
  render(wrap(<NotesPage opening={opening()} />));
  expect(screen.getByText('Showing 2 of 2')).toBeInTheDocument();
  await act(async () => {});
  expect(controls.fetch).not.toHaveBeenCalled();
  expect(
    screen.queryByText('We could not load the notes'),
  ).not.toBeInTheDocument();
});

function paged(page = 1, total = 23): ReadableGlobalNotes {
  const data = opening();
  return {
    ...data,
    notes: Array.from(
      { length: Math.min(10, Math.max(0, total - (page - 1) * 10)) },
      (_, i) => ({
        ...data.notes[0],
        id: total - (page - 1) * 10 - i,
        title: `Entry ${total - (page - 1) * 10 - i}`,
      }),
    ),
    total,
    page,
    totalPages: Math.ceil(total / 10),
    hasMore: page < Math.ceil(total / 10),
    nextCursor: page < Math.ceil(total / 10) ? '14' : null,
  };
}
test('older loads once, keeps cards/count while pending, retries without advancing, then focuses and announces', async () => {
  window.history.replaceState(null, '', '/en/dreps/notes?network=preview');
  const originalHistory = window.history.length;
  controls.fetch.mockRejectedValueOnce(Error('offline'));
  render(wrap(<NotesPage opening={paged()} />));
  const older = screen.getByRole('link', { name: 'Show older notes' });
  expect(older).toHaveAttribute('href', expect.stringContaining('page=2'));
  fireEvent.click(older);
  await screen.findByText('We could not load older notes. Try again.');
  expect(screen.getAllByRole('article')).toHaveLength(10);
  expect(window.location.search).not.toContain('page=2');
  let finish: (value: ReadableGlobalNotes) => void = () => {};
  controls.fetch.mockImplementationOnce(
    () =>
      new Promise<ReadableGlobalNotes>((resolve) => {
        finish = resolve;
      }),
  );
  fireEvent.click(older);
  fireEvent.click(older);
  expect(screen.getByText('Showing 10 of 23')).toBeInTheDocument();
  await waitFor(() => expect(controls.fetch).toHaveBeenCalledTimes(2));
  await act(async () => finish(paged(2)));
  expect(screen.getAllByRole('article')).toHaveLength(20);
  expect(document.activeElement?.id).toBe('note-card-13');
  expect(screen.getByText('10 older notes added.')).toBeInTheDocument();
  expect(window.location.search).toContain('page=2');
  expect(window.location.search).toContain('network=preview');
  expect(window.history.length).toBe(originalHistory);
  expect(screen.getByRole('link', { name: 'Entry 23' })).toHaveAttribute(
    'href',
    expect.stringContaining('notesFrom=global'),
  );
});
test('shared page URL and Back rebuild twenty readable cards, bounded at the end', async () => {
  window.history.replaceState(null, '', '/en/dreps/notes?page=2');
  controls.fetch.mockImplementation(async (_credentials, _signal, page = 1) =>
    paged(page),
  );
  render(wrap(<NotesPage opening={paged()} requestedPage={2} />));
  await screen.findByText('Showing 20 of 23');
  window.history.replaceState(
    null,
    '',
    '/en/dreps/notes?page=9999999999999999',
  );
  fireEvent.popState(window);
  await screen.findByText('Showing 23 of 23');
  expect(
    screen.queryByRole('link', { name: 'Show older notes' }),
  ).not.toBeInTheDocument();
});
test('focus revalidation removes restricted cards and totals before a delayed response, and ignores it on signout', async () => {
  controls.authenticated = true;
  controls.generation = 1;
  controls.ownership = 'owner-claimed';
  controls.session.mockResolvedValue({
    stakeKey: 'stake_reader',
    expiresAt: '2099-01-01T00:00:00Z',
  });
  const privateData = opening();
  privateData.notes[0].title = 'PRIVATE_SENTINEL';
  privateData.notes[0].sharing = 'myself';
  controls.fetch.mockResolvedValueOnce(privateData);
  const { rerender } = render(wrap(<NotesPage opening={opening()} />));
  await screen.findByText('PRIVATE_SENTINEL');
  let finish: (value: ReadableGlobalNotes) => void = () => {};
  controls.fetch.mockImplementationOnce(
    () =>
      new Promise<ReadableGlobalNotes>((resolve) => {
        finish = resolve;
      }),
  );
  fireEvent.focus(window);
  expect(screen.queryByText('PRIVATE_SENTINEL')).not.toBeInTheDocument();
  expect(screen.queryByText(/Showing/)).not.toBeInTheDocument();
  await act(async () => {});
  controls.authenticated = false;
  controls.generation = null;
  rerender(wrap(<NotesPage opening={opening()} />));
  await act(async () => finish(privateData));
  expect(screen.queryByText('PRIVATE_SENTINEL')).not.toBeInTheDocument();
});

test('account and ownership changes immediately hide the previous reader, even if a stale request resolves', async () => {
  controls.authenticated = true;
  controls.generation = 1;
  controls.ownership = 'owner-claimed';
  controls.session.mockResolvedValue({
    stakeKey: 'stake_reader',
    expiresAt: '2099-01-01T00:00:00Z',
  });
  const data = opening();
  data.notes[0].title = 'OWNER_PRIVATE';
  data.notes[0].sharing = 'myself';
  controls.fetch.mockResolvedValueOnce(data);
  const { rerender } = render(wrap(<NotesPage opening={opening()} />));
  await screen.findByText('OWNER_PRIVATE');
  controls.fetch.mockImplementation(() => new Promise(() => {}));
  controls.ownership = 'not-owner';
  rerender(wrap(<NotesPage opening={opening()} />));
  expect(screen.queryByText('OWNER_PRIVATE')).not.toBeInTheDocument();
  expect(screen.queryByText(/Showing/)).not.toBeInTheDocument();
  controls.generation = 2;
  rerender(wrap(<NotesPage opening={opening()} />));
  expect(screen.queryByText('OWNER_PRIVATE')).not.toBeInTheDocument();
});
test('a session read that finds no cookie ends the sign-in without reading private notes', async () => {
  controls.authenticated = true;
  controls.generation = 1;
  controls.session.mockResolvedValue(null);
  render(wrap(<NotesPage opening={opening()} />));
  await waitFor(() => expect(controls.endSession).toHaveBeenCalledWith(1));
  expect(controls.fetch).not.toHaveBeenCalled();
});
test('pagehide strips restricted cards before the page can enter the back-forward cache', async () => {
  controls.authenticated = true;
  controls.generation = 1;
  controls.session.mockResolvedValue({
    stakeKey: 'stake_reader',
    expiresAt: '2099-01-01T00:00:00Z',
  });
  const data = opening();
  data.notes[0].title = 'BFCACHE_PRIVATE';
  data.notes[0].sharing = 'delegators';
  controls.fetch.mockResolvedValue(data);
  render(wrap(<NotesPage opening={opening()} />));
  await screen.findByText('BFCACHE_PRIVATE');
  fireEvent(window, new Event('pagehide'));
  expect(screen.queryByText('BFCACHE_PRIVATE')).not.toBeInTheDocument();
  expect(screen.queryByText(/Showing/)).not.toBeInTheDocument();
});

test('Strict Mode preserves an anonymous continuation through effect reconnection', async () => {
  controls.fetch.mockImplementation(async (_credentials, _signal, page = 1) =>
    paged(page),
  );
  render(
    wrap(
      <StrictMode>
        <NotesPage opening={paged()} />
      </StrictMode>,
    ),
  );
  fireEvent.click(screen.getByRole('link', { name: 'Show older notes' }));
  await screen.findByText('Showing 20 of 23');
  expect(screen.getAllByRole('article')).toHaveLength(20);
});
test('Activity reactivation revalidates the signed-in audience before it can redisplay restricted data', async () => {
  controls.authenticated = true;
  controls.generation = 1;
  controls.session.mockResolvedValue({
    stakeKey: 'stake_reader',
    expiresAt: '2099-01-01T00:00:00Z',
  });
  const data = opening();
  data.notes[0].title = 'HIDDEN_PRIVATE';
  data.notes[0].sharing = 'delegators';
  const publicOpening = opening();
  controls.fetch
    .mockResolvedValueOnce(data)
    .mockImplementation(() => new Promise(() => {}));
  const { rerender } = render(
    wrap(
      <Activity mode="visible">
        <NotesPage opening={publicOpening} />
      </Activity>,
    ),
  );
  await screen.findByText('HIDDEN_PRIVATE');
  rerender(
    wrap(
      <Activity mode="hidden">
        <NotesPage opening={publicOpening} />
      </Activity>,
    ),
  );
  await act(async () => {});
  rerender(
    wrap(
      <Activity mode="visible">
        <NotesPage opening={publicOpening} />
      </Activity>,
    ),
  );
  await act(async () => {});
  expect(screen.queryByText('HIDDEN_PRIVATE')).not.toBeInTheDocument();
  expect(screen.queryByText(/Showing/)).not.toBeInTheDocument();
});
test.each([
  { stakeKey: 'other_account', expiresAt: '2099-01-01T00:00:00Z' },
  { stakeKey: 'stake_reader', expiresAt: '2000-01-01T00:00:00Z' },
])(
  'a different or expired cookie session cannot authorize even the initial signed-in read: %j',
  async (session) => {
    controls.authenticated = true;
    controls.generation = 1;
    controls.session.mockResolvedValue(session);
    render(wrap(<NotesPage opening={opening()} />));
    await waitFor(() => expect(controls.endSession).toHaveBeenCalledWith(1));
    expect(controls.fetch).not.toHaveBeenCalled();
    expect(screen.queryByText(/Showing/)).not.toBeInTheDocument();
  },
);

test('a delegation removal replaces the same-session list and count on revalidation', async () => {
  controls.authenticated = true;
  controls.generation = 1;
  controls.session.mockResolvedValue({
    stakeKey: 'stake_reader',
    expiresAt: '2099-01-01T00:00:00Z',
  });
  const data = opening();
  data.notes.push({
    ...data.notes[0],
    id: 8,
    title: 'DELEGATION_REVOKED',
    sharing: 'delegators',
  });
  data.total = 3;
  controls.fetch.mockResolvedValueOnce(data).mockResolvedValue(opening());
  render(wrap(<NotesPage opening={opening()} />));
  await screen.findByText('Showing 3 of 3');
  fireEvent.focus(window);
  expect(screen.queryByText('DELEGATION_REVOKED')).not.toBeInTheDocument();
  await screen.findByText('Showing 2 of 2');
  expect(screen.queryByText('DELEGATION_REVOKED')).not.toBeInTheDocument();
});

test('Back to a smaller prefix never reuses a deeper server opening', async () => {
  window.history.replaceState(null, '', '/en/dreps/notes?page=2');
  const deep = {
    ...paged(),
    notes: [...paged().notes, ...paged(2).notes],
    loadedPages: 2,
  };
  controls.fetch.mockImplementation(async (_credentials, _signal, page = 1) =>
    paged(page),
  );
  render(wrap(<NotesPage opening={deep} requestedPage={2} />));
  expect(screen.getAllByRole('article')).toHaveLength(20);
  window.history.replaceState(null, '', '/en/dreps/notes?page=1');
  fireEvent.popState(window);
  await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(10));
});

test('anonymous focus and visibility changes keep the public prefix without re-reading it', async () => {
  window.history.replaceState(null, '', '/en/dreps/notes?page=2');
  controls.fetch.mockImplementation(async (_credentials, _signal, page = 1) =>
    paged(page),
  );
  render(wrap(<NotesPage opening={paged()} requestedPage={2} />));
  await screen.findByText('Showing 20 of 23');
  const reads = controls.fetch.mock.calls.length;
  fireEvent.focus(window);
  fireEvent(document, new Event('visibilitychange'));
  await act(async () => {});
  expect(controls.fetch).toHaveBeenCalledTimes(reads);
  expect(screen.getAllByRole('article')).toHaveLength(20);
});
