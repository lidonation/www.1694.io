import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { NoteDetail } from '@/components/dreps/notes/NoteDetail';
import { noteDetailMetadata } from '@/lib/noteDetailPage';
import {
  getNoteDetail,
  type NoteDetail as Result,
} from '@/services/requests/getNoteDetail';
import messagesCatalog from '../../../messages/en.json';
import { startSession, clearSession } from '@/auth/sessionState';
import { AuthMethod } from '../../../types/auth';
const messages = messagesCatalog.noteDetail;
vi.mock('@/hooks/useProfileOwnership', () => ({
  useProfileOwnership: () => ({ state: 'visitor', isOwner: false }),
}));
const auth = vi.hoisted(() => ({
  isAuthenticated: false,
  accountInfo: { stakeKeyBech32: 'stake_reader', addressBech32: 'addr_reader' },
  requestSignIn: vi.fn(),
}));
vi.mock('@/context/authContext', () => ({ useAuth: () => auth }));
const ogHash = vi.hoisted(() =>
  vi.fn(async () => 'abcdef0123456789abcdef0123456789'),
);
vi.mock('@/services/requests/ogImages', () => ({ getOgImageHash: ogHash }));
vi.mock('@/services/requests/getNoteDetail', async (original) => ({
  ...(await original<typeof import('@/services/requests/getNoteDetail')>()),
  getNoteDetail: vi.fn(),
}));
vi.mock('@/navigation', () => ({
  Link: ({ children, href, ...props }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
const author = { id: 'drep1author', profileId: 7, name: 'Ada Lovelace' };
const readable: Result = {
  status: 'readable',
  note: {
    id: 8,
    author: { drepId: 7, voterId: author.id },
    title: 'Private title',
    content: 'Private body',
    visibility: 'myself',
    createdAt: '2026-11-20T00:00:00.000Z',
    editedAt: null,
    uploads: [],
    links: [],
    tag: [],
  },
};
const gate: Result = {
  status: 'for_delegators',
  author: { drepId: 7, voterId: author.id },
};
function element(opening: Result | null = null) {
  return (
    <NextIntlClientProvider
      locale="en"
      timeZone="UTC"
      messages={{
        noteDetail: messages,
        common: messagesCatalog.common,
        ui: { breadcrumb: 'Breadcrumb' },
      }}
    >
      <NoteDetail noteId="8" author={author} opening={opening} />
    </NextIntlClientProvider>
  );
}
function signIn() {
  auth.isAuthenticated = true;
  startSession({
    stakeKey: auth.accountInfo.stakeKeyBech32,
    loginMethod: AuthMethod.HOT_WALLET,
    expiresAt: '2030-01-01T00:00:00.000Z',
  });
}
beforeEach(() => {
  vi.mocked(getNoteDetail).mockReset();
  auth.isAuthenticated = false;
  auth.requestSignIn.mockReset();
  clearSession();
  document.title = '';
});
afterEach(() => clearSession());
test('loading is announced, then the signed-out gate signs in without changing the address', async () => {
  const pending = Promise.withResolvers<Result>();
  vi.mocked(getNoteDetail).mockReturnValueOnce(pending.promise);
  render(element());
  expect(screen.getByRole('status')).toHaveTextContent('Loading note…');
  await act(async () => pending.resolve(gate));
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
    'This note is for delegators.',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  expect(auth.requestSignIn).toHaveBeenCalledOnce();
  expect(screen.getAllByRole('link', { name: 'All notes' })[0]).toHaveAttribute(
    'href',
    '/dreps/drep1author/notes',
  );
  expect(document.title).not.toContain('Private');
});
test('signed-in non-delegator has no Sign in action and never claims an unverified delegation', async () => {
  signIn();
  vi.mocked(getNoteDetail).mockResolvedValue(gate);
  render(element());
  expect(
    await screen.findByText(/You are signed in with addr_reader/),
  ).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Sign in' })).toBeNull();
});
test('failure retains working All notes and retry; unavailable has one uniform message', async () => {
  vi.mocked(getNoteDetail)
    .mockResolvedValueOnce({ status: 'failed' })
    .mockResolvedValueOnce({ status: 'unavailable' });
  render(element());
  fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
  expect(
    await screen.findByRole('heading', { name: 'This note is not available.' }),
  ).toBeVisible();
  expect(screen.getByText(messages.unavailable)).toBeVisible();
  expect(screen.getAllByRole('link', { name: 'All notes' })).toHaveLength(2);
});
test('sign-out removes private content/title immediately and ignores a delayed old-session response', async () => {
  signIn();
  const pending = Promise.withResolvers<Result>();
  vi.mocked(getNoteDetail)
    .mockResolvedValueOnce(readable)
    .mockReturnValueOnce(pending.promise)
    .mockResolvedValue(gate);
  const view = render(element());
  expect(await screen.findByText('Private body')).toBeVisible();
  expect(document.title).toContain('Private title');
  fireEvent.focus(window);
  expect(screen.queryByText('Private body')).toBeNull();
  act(() => {
    clearSession();
    auth.isAuthenticated = false;
    view.rerender(element());
  });
  expect(document.title).not.toContain('Private');
  await act(async () => pending.resolve(readable));
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeVisible(),
  );
  expect(screen.queryByText('Private body')).toBeNull();
  expect(document.title).not.toContain('Private');
});
test('focus revalidates public notes in place without blanking the page', async () => {
  const pending = Promise.withResolvers<Result>();
  const shared: Result = {
    status: 'readable',
    note: { ...readable.note, visibility: 'everyone', content: 'Public body' },
  };
  vi.mocked(getNoteDetail)
    .mockResolvedValueOnce(shared)
    .mockReturnValueOnce(pending.promise);
  render(element());
  expect(await screen.findByText('Public body')).toBeVisible();
  fireEvent.focus(window);
  expect(screen.getByText('Public body')).toBeVisible();
  expect(screen.queryByText(messages.loading)).toBeNull();
  await act(async () => pending.resolve({ status: 'unavailable' }));
  expect(
    await screen.findByRole('heading', { name: 'This note is not available.' }),
  ).toBeVisible();
  expect(screen.queryByText('Public body')).toBeNull();
  expect(getNoteDetail).toHaveBeenCalledTimes(2);
});
test('restricted server HTML and metadata never contain title/text; private and missing metadata are identical', async () => {
  const html = renderToStaticMarkup(element(gate));
  expect(html).not.toMatch(/Private title|Private body/);
  expect(html).toContain('This note is for delegators.');
  expect(await noteDetailMetadata('en', author.id, '8', readable)).toEqual(
    await noteDetailMetadata('en', author.id, '8', {
      status: 'unavailable',
    }),
  );
  expect(
    JSON.stringify(await noteDetailMetadata('en', author.id, '8', gate)),
  ).not.toMatch(/Private/);
  const unknown = renderToStaticMarkup(element({ status: 'unavailable' }));
  expect(unknown).toContain(messages.unavailable);
  expect(unknown).not.toMatch(/Private title|Private body/);
});

test('a public note links its own OG image; restricted notes keep the branded card (#800)', async () => {
  ogHash.mockClear();
  const shared: Result = {
    status: 'readable',
    note: { ...readable.note, visibility: 'everyone' },
  };
  const metadata = await noteDetailMetadata('en', author.id, '8', shared);
  expect(ogHash).toHaveBeenCalledWith('note', '8', 'en');
  expect(metadata.openGraph?.images).toEqual([
    expect.objectContaining({
      url: '/og/note/8/abcdef0123456789abcdef0123456789.png',
      width: 1200,
      height: 630,
    }),
  ]);
  ogHash.mockClear();
  for (const result of [readable, gate, { status: 'unavailable' } as const]) {
    const restricted = await noteDetailMetadata('en', author.id, '8', result);
    expect(JSON.stringify(restricted.openGraph?.images)).toContain(
      '/og/1694-default.png',
    );
  }
  expect(ogHash).not.toHaveBeenCalled();
  ogHash.mockResolvedValueOnce(null as never);
  const pending = await noteDetailMetadata('en', author.id, '8', shared);
  expect(JSON.stringify(pending.openGraph?.images)).toContain(
    '/og/1694-default.png',
  );
});

test('explicit global return context is used by both breadcrumb and mobile All notes', () => {
  render(
    <NextIntlClientProvider
      locale="en"
      timeZone="UTC"
      messages={{ ...messagesCatalog, noteDetail: messages }}
    >
      <NoteDetail
        noteId="8"
        author={author}
        opening={gate}
        returnHref="/dreps/notes?page=2&network=preview"
      />
    </NextIntlClientProvider>,
  );
  for (const name of [messages.notes, messages.allNotes])
    for (const link of screen.getAllByRole('link', { name }))
      expect(link).toHaveAttribute(
        'href',
        '/dreps/notes?page=2&network=preview',
      );
});
