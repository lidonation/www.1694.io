import {
  act,
  fireEvent,
  render,
  screen,
  within,
  waitFor,
} from '@testing-library/react';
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
  fetch: vi.fn(),
  signIn: vi.fn(),
}));
vi.mock('@/context/authContext', () => ({
  useAuth: () => ({
    isAuthenticated: controls.authenticated,
    isAuthenticating: false,
    accountInfo: { dRepInfo: { dRepIdBech32: 'drep_ada' } },
    requestSignIn: controls.signIn,
  }),
}));
vi.mock('@/auth/sessionState', () => ({
  sessionGeneration: () => controls.generation,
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
