import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
  waitFor,
} from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, expect, test, vi } from 'vitest';
import { deleteNote } from '@/services/requests/deleteNote';
import { keepNoteDeleteReceipt } from '@/lib/noteDeletion';
import { setDraftOwner } from '@/lib/accountDrafts';
import { ProfileNotesTab } from '@/components/dreps/notes/ProfileNotesTab';
import type { ProfileNotesPage } from '@/services/requests/getProfileNotes';
import { longTag, noteCard, notesPage } from '../fixtures/profileNotes';
import en from '../../../messages/en.json';
import { createAgent } from '@ui-sdk/react/agent';
import profileNotes from '../../../messages/profile-notes.en.json';
import { expectNoAxeViolations } from './ui/helpers';

const controls = vi.hoisted(() => ({
  fetch: vi.fn(),
  signIn: vi.fn(),
  generation: null as number | null,
  ownership: 'owner-claimed',
}));
vi.mock('@/context/authContext', () => ({
  useAuth: () => ({
    isAuthenticated: controls.generation !== null,
    requestSignIn: controls.signIn,
  }),
}));
vi.mock('@/hooks/useProfileOwnership', () => ({
  useProfileOwnership: () => ({
    state: controls.ownership,
    isOwner: controls.ownership === 'owner-claimed',
  }),
}));
vi.mock('@/components/votes/NoteRationaleEntry', () => ({
  NoteRationaleEntry: ({ title }: { title: string }) => (
    <button aria-label={`Use ${title} as vote rationale`}>
      Use as vote rationale
    </button>
  ),
}));
vi.mock('@/auth/sessionState', () => ({
  sessionGeneration: () => controls.generation,
}));
vi.mock('@/services/requests/getProfileNotes', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('@/services/requests/getProfileNotes')
  >()),
  getProfileNotes: controls.fetch,
}));

vi.mock('@/services/requests/deleteNote', () => ({ deleteNote: vi.fn() }));

const path = '/en/dreps/drep-test/notes';
function tab(opening = notesPage(23, 10, '14')) {
  return (
    <NextIntlClientProvider
      locale="en"
      timeZone="UTC"
      messages={{ ...en, profileNotes }}
    >
      <AppRouterContext.Provider
        value={
          {
            push: vi.fn(),
            replace: vi.fn(),
            refresh: vi.fn(),
            back: vi.fn(),
            forward: vi.fn(),
            prefetch: vi.fn(),
          } as never
        }
      >
        <ProfileNotesTab
          drepId="drep-test"
          profileId={7}
          author="Ada"
          opening={{ ...opening, loadedPages: 1 }}
        />
      </AppRouterContext.Provider>
    </NextIntlClientProvider>
  );
}

afterEach(() => {
  cleanup();
  controls.generation = null;
  controls.ownership = 'owner-claimed';
  vi.resetAllMocks();
  window.history.replaceState(null, '', '/');
});

test('renders safe excerpts, actual edit dates, accessible reaction counts and only nonzero attachment counts', () => {
  const base = notesPage(2, 2, null, 2);
  const note = {
    ...noteCard(2),
    title: 'Budget vote',
    excerpt: '<em>Plain text, not HTML</em>',
    editedAt: '2026-10-05T00:00:00.000Z',
    fileCount: 2,
    responseCount: 9,
  };
  render(tab({ ...base, notes: [note, noteCard(1)] }));
  const article = within(screen.getByRole('article', { name: 'Budget vote' }));
  expect(article.getByRole('link', { name: 'Budget vote' })).toHaveAttribute(
    'href',
    `${path}/2`,
  );
  expect(article.getByRole('link', { name: 'Read note' })).toHaveAttribute(
    'href',
    `${path}/2`,
  );
  expect(article.getByText('Oct 3, 2026')).toHaveAttribute(
    'datetime',
    note.createdAt,
  );
  expect(article.getByText('Oct 5, 2026')).toHaveAttribute(
    'datetime',
    note.editedAt,
  );
  expect(article.getByText('Files: 2')).toBeVisible();
  expect(article.queryByText(/Links:/)).not.toBeInTheDocument();
  expect(article.getByText('budget')).toBeVisible();
  expect(article.getByText('Thumbs down:')).toBeInTheDocument();
  expect(article.getByText('9 responses')).toBeVisible();
  expect(article.getByText(note.excerpt).querySelector('em')).toBeNull();
  expect(
    screen.queryByRole('link', { name: 'Show older notes' }),
  ).not.toBeInTheDocument();
});

test('loads older notes without adding history entries and announces and focuses the first new card', async () => {
  window.history.replaceState(null, '', path);
  const length = window.history.length;
  let resolve!: (page: ProfileNotesPage) => void;
  controls.fetch.mockImplementation(
    () =>
      new Promise<ProfileNotesPage>((done) => {
        resolve = done;
      }),
  );
  render(tab(notesPage(33, 10, '24', 33)));
  expect(screen.getAllByText('Showing 10 of 33')[0]).toBeVisible();
  fireEvent.click(screen.getByRole('link', { name: 'Show older notes' }));
  expect(
    screen.getByRole('link', { name: 'Loading older notes…' }),
  ).toBeVisible();
  expect(screen.getAllByRole('article')).toHaveLength(10);
  expect(controls.fetch.mock.calls[0].slice(0, 3)).toEqual([7, '24', 'omit']);
  const next = notesPage(23, 10, '14', 33);
  await act(async () => {
    resolve({ ...next, numbers: { ...next.numbers!, reactionCount: 99 } });
  });
  expect((await screen.findAllByText('Showing 20 of 33'))[0]).toBeVisible();
  expect(
    within(screen.getByRole('region', { name: 'Notes in numbers' })).getByText(
      '29',
    ),
  ).toBeVisible();
  expect(screen.getAllByRole('article')).toHaveLength(20);
  expect(screen.getByRole('article', { name: 'Note 23' })).toHaveFocus();
  expect(screen.getByRole('status')).toHaveTextContent('10 older notes added.');
  expect(window.location.search).toBe('?page=2');
  fireEvent.click(screen.getByRole('link', { name: 'Show older notes' }));
  expect(screen.getByRole('status')).toBeEmptyDOMElement();
  await act(async () => {
    resolve(notesPage(13, 10, '4', 33));
  });
  expect((await screen.findAllByText('Showing 30 of 33'))[0]).toBeVisible();
  expect(screen.getByRole('article', { name: 'Note 13' })).toHaveFocus();
  expect(screen.getByRole('status')).toHaveTextContent('10 older notes added.');
  expect(window.location.search).toBe('?page=3');
  expect(window.history.length).toBe(length);
});

test.each([
  ['non-delegator', 'Your wallet does not delegate to this DRep', 'everyone'],
  ['delegator', 'You delegate to this DRep', 'delegators'],
  ['owner', 'You see every note you have written', 'myself'],
] as const)(
  'uses the %s server audience and drops restricted content on sign-out',
  async (reader, sentence, sharing) => {
    const rendered = render(tab());
    expect(
      screen.getByText(/Some notes may be shared with delegators only/),
    ).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(controls.signIn).toHaveBeenCalledOnce();
    controls.generation = 1;
    controls.fetch.mockResolvedValue({
      ...notesPage(1, 1, null, 1),
      reader,
      notes: [{ ...noteCard(99), title: 'Session note', sharing }],
    });
    rendered.rerender(tab());
    expect(
      screen.queryByRole('button', { name: 'Sign in' }),
    ).not.toBeInTheDocument();
    const card = await screen.findByRole('article', { name: 'Session note' });
    expect(screen.getByText(new RegExp(sentence))).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Sign in' }),
    ).not.toBeInTheDocument();
    if (sharing !== 'everyone')
      expect(
        within(card).getByText(
          sharing === 'myself' ? 'Only you' : 'Delegators only',
        ),
      ).toBeVisible();
    controls.generation = null;
    controls.ownership = 'owner-claimed';
    rendered.rerender(tab());
    expect(screen.queryByText('Session note')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeVisible();
  },
);

test('About notes is closed on a fresh visit and the figures use server-provided totals and labels', async () => {
  const rendered = render(tab(notesPage(23, 2, '22')));
  const about = screen.getByRole('button', { name: 'About notes' });
  expect(about).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByText('Written by')).not.toBeInTheDocument();
  about.focus();
  fireEvent.keyDown(about, { key: 'Enter' });
  expect(about).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByText('Written by')).toBeVisible();
  expect(screen.getByText('Language')).toBeVisible();
  await expectNoAxeViolations(rendered.container);
  fireEvent.keyDown(about, { key: ' ' });
  expect(about).toHaveAttribute('aria-expanded', 'false');
  const numbers = within(
    screen.getByRole('region', { name: 'Notes in numbers' }),
  );
  expect(numbers.getByText('Notes published')).toBeVisible();
  expect(numbers.getByText('29')).toBeVisible();
  expect(numbers.getByText('30')).toBeVisible();
  expect(numbers.getByText('11 of 23')).toBeVisible();
  expect(numbers.getByText('1.3')).toBeVisible();
  expect(numbers.getByText('May')).toBeVisible();
  expect(numbers.getAllByText('0')).toHaveLength(6);
  expect(numbers.getByText(longTag)).toHaveAttribute('title', longTag);
  fireEvent.click(about);
  expect(about).toHaveAttribute('aria-expanded', 'true');
  rendered.unmount();
  const page = notesPage(23, 10, '14');
  render(tab({ ...page, numbers: { ...page.numbers!, tags: [] } }));
  expect(screen.getByRole('button', { name: 'About notes' })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  expect(screen.queryByText('Most used tags')).not.toBeInTheDocument();
});

test('merges tags that differ only by spacing or case and drops blank ones', () => {
  const base = notesPage(1, 1, null, 1);
  render(
    tab({
      ...base,
      notes: [
        {
          ...noteCard(1),
          tags: [' Budget ', 'budget', '  ', 'Treasury  2026'],
        },
      ],
    }),
  );
  const tags = within(screen.getByRole('article', { name: 'Note 1' }))
    .getAllByRole('listitem')
    .map((item) => item.textContent);
  expect(tags).toEqual(['Budget', 'Treasury 2026']);
});

test('a failed older page for a signed-in reader without a public opening reports the failure instead of a blank tab', async () => {
  controls.generation = 1;
  controls.fetch
    .mockResolvedValueOnce({
      ...notesPage(23, 10, '14'),
      reader: 'delegator',
    })
    .mockRejectedValueOnce(new Error('offline'));
  render(
    <NextIntlClientProvider
      locale="en"
      timeZone="UTC"
      messages={{ ...en, profileNotes }}
    >
      <AppRouterContext.Provider
        value={
          {
            push: vi.fn(),
            replace: vi.fn(),
            refresh: vi.fn(),
            back: vi.fn(),
            forward: vi.fn(),
            prefetch: vi.fn(),
          } as never
        }
      >
        <ProfileNotesTab
          drepId="drep-test"
          profileId={7}
          author="Ada"
          opening={null}
        />
      </AppRouterContext.Provider>
    </NextIntlClientProvider>,
  );
  fireEvent.click(
    await screen.findByRole('link', { name: 'Show older notes' }),
  );
  expect(await screen.findByText('We could not load the notes.')).toBeVisible();
  expect(screen.queryAllByRole('article')).toHaveLength(0);
});

test('Back to a note that is no longer listed still restores the scroll position once', () => {
  const scrollTo = vi.fn();
  vi.stubGlobal('scrollTo', scrollTo);
  window.history.replaceState(
    { __1694ProfileNotesReturn: { id: 999, top: 640 } },
    '',
    path,
  );
  render(tab());
  expect(scrollTo).toHaveBeenCalledWith({ top: 640, behavior: 'instant' });
  expect(window.history.state?.__1694ProfileNotesReturn).toBeUndefined();
  vi.unstubAllGlobals();
});

test('loading has placeholders, failure is isolated, retry recovers and empty does not reveal restricted notes', async () => {
  controls.fetch
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(notesPage(0, 0, null, 0));
  render(
    <NextIntlClientProvider
      locale="en"
      timeZone="UTC"
      messages={{ ...en, profileNotes }}
    >
      <AppRouterContext.Provider
        value={
          {
            push: vi.fn(),
            replace: vi.fn(),
            refresh: vi.fn(),
            back: vi.fn(),
            forward: vi.fn(),
            prefetch: vi.fn(),
          } as never
        }
      >
        <ProfileNotesTab
          drepId="drep-test"
          profileId={7}
          author="Ada"
          opening={null}
        />
      </AppRouterContext.Provider>
    </NextIntlClientProvider>,
  );
  expect(screen.getByText('Loading notes…')).toBeVisible();
  expect(document.querySelectorAll('[data-skeleton]').length).toBeGreaterThan(
    0,
  );
  expect(
    await screen.findByText(
      'The notes service did not respond. The rest of this profile is not affected.',
    ),
  ).toBeVisible();
  expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByText('No notes yet.')).toBeVisible();
  expect(
    screen.getByText(
      'Ada has not published a note that you can read. Their votes and delegation changes are on the Timeline.',
    ),
  ).toBeVisible();
  expect(controls.fetch).toHaveBeenCalledTimes(2);
  expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  expect(screen.queryByText(/Coming soon/)).not.toBeInTheDocument();
});

test('a delegation check failure stays above the list and can be retried', async () => {
  controls.generation = 1;
  controls.fetch
    .mockResolvedValueOnce({ ...notesPage(1, 1, null, 1), reader: 'unchecked' })
    .mockResolvedValueOnce({
      ...notesPage(1, 1, null, 1),
      reader: 'delegator',
    });
  render(tab());
  expect(
    await screen.findByText(/We could not check your delegation/),
  ).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByText(/You delegate to this DRep/)).toBeVisible();
});

test('titles retain their full accessible text while visually clamped and private cards have no interaction counts', () => {
  const title = 'Long title '.repeat(30).trim();
  const page = notesPage(1, 1, null, 1284);
  render(
    tab({ ...page, notes: [{ ...noteCard(1), title, sharing: 'myself' }] }),
  );
  expect(screen.getByRole('heading', { name: title })).toHaveClass(
    'line-clamp-3',
  );
  expect(
    screen.getByText(
      'Only you can see this note, so nobody can respond to it.',
    ),
  ).toBeVisible();
  expect(screen.queryByText('Heart:')).not.toBeInTheDocument();
  expect(screen.getAllByText('Showing 1 of 1,284')[0]).toBeVisible();
});

const ownerPage = () => ({
  ...notesPage(3, 3, null, 3),
  reader: 'owner' as const,
  total: 3,
  sharingCounts: { everyone: 1, delegators: 1, myself: 1 },
  notes: [
    noteCard(3),
    { ...noteCard(2), sharing: 'delegators' as const },
    { ...noteCard(1), sharing: 'myself' as const },
  ],
});

test('owner chips use server counts, filter the URL, restore Back and keep unfiltered figures even with no matches', async () => {
  controls.generation = 1;
  window.history.replaceState(null, '', `${path}?page=2&keep=yes`);
  controls.fetch.mockImplementation(
    async (_id, _cursor, _credentials, _signal, sharing) => {
      const page = ownerPage();
      const notes = sharing
        ? page.notes.filter((note) => sharing.includes(note.sharing))
        : page.notes;
      return { ...page, notes, filteredTotal: notes.length };
    },
  );
  render(tab());
  const everyone = await screen.findByRole('button', { name: 'Everyone · 1' });
  expect(everyone).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getAllByRole('link', { name: 'Edit' })).toHaveLength(3);
  expect(
    screen.getAllByRole('button', { name: /Use Note .* as vote rationale/ }),
  ).toHaveLength(3);
  expect(
    screen.getByText('Counts cover every note you have written.'),
  ).toBeVisible();
  fireEvent.click(everyone);
  await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(2));
  expect(window.location.search).toContain('keep=yes');
  expect(window.location.search).not.toContain('page=');
  expect(new URLSearchParams(window.location.search).getAll('sharing')).toEqual(
    ['delegators', 'myself'],
  );
  fireEvent.click(screen.getByRole('button', { name: 'Delegators only · 1' }));
  await screen.findByRole('button', { name: 'Only you · 1' });
  fireEvent.click(screen.getByRole('button', { name: 'Only you · 1' }));
  expect(
    await screen.findByText('No notes match your Show choices.'),
  ).toBeVisible();
  expect(screen.getByRole('complementary')).toBeVisible();
  expect(
    screen.getByText('Counts cover every note you have written.'),
  ).toBeVisible();
  window.history.replaceState(null, '', `${path}?sharing=everyone`);
  fireEvent.popState(window);
  expect(await screen.findByRole('article', { name: 'Note 3' })).toBeVisible();
  expect(screen.getAllByRole('article')).toHaveLength(1);
});

test.each(['checking', 'unavailable', 'not-owner'])(
  'owner controls and private cards disappear while ownership is %s',
  async (state) => {
    controls.generation = 1;
    controls.ownership = state;
    controls.fetch.mockResolvedValue(ownerPage());
    render(tab());
    await act(async () => {});
    expect(
      screen.queryByRole('button', { name: /Everyone ·/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: 'Edit' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText(
        'Only you can see this note, so nobody can respond to it.',
      ),
    ).not.toBeInTheDocument();
  },
);

test('an agent discovers and toggles the Show chips through UI SDK', async () => {
  controls.generation = 1;
  controls.fetch.mockResolvedValue(ownerPage());
  render(tab());
  await screen.findByRole('button', { name: 'Everyone · 1' });
  const agent = createAgent();
  const entries = agent
    .snapshot()
    .filter((entry) => !entry.offPage && entry.component !== 'more');
  for (const entry of entries) expect(entry.label).toBeTruthy();
  for (const label of ['Everyone · 1', 'Delegators only · 1', 'Only you · 1'])
    expect(entries.map((entry) => entry.label)).toContain(label);
  await act(async () => {
    expect(
      (
        await agent.act({
          steps: [{ ref: 'Everyone · 1', action: 'setPressed', args: [false] }],
        })
      ).ok,
    ).toBe(true);
  });
  expect(screen.getByRole('button', { name: 'Everyone · 1' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
});

test('an owner empty state explains notes and offers writing; losing ownership removes private material immediately', async () => {
  controls.generation = 1;
  controls.fetch.mockResolvedValue({
    ...ownerPage(),
    notes: [],
    total: 0,
    filteredTotal: 0,
    sharingCounts: { everyone: 0, delegators: 0, myself: 0 },
  });
  const rendered = render(tab());
  expect(
    await screen.findByText('You have not written a note yet'),
  ).toBeVisible();
  expect(
    screen.getByText(/Use a note to explain a vote before or after/),
  ).toBeVisible();
  expect(screen.getByRole('link', { name: 'Write a note' })).toHaveAttribute(
    'href',
    '/en/dreps/workflow/notes/new',
  );
  expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  controls.fetch.mockResolvedValue(ownerPage());
  rendered.unmount();
  const second = render(tab());
  await screen.findByRole('button', { name: 'Only you · 1' });
  expect(
    screen.getByText(
      'Only you can see this note, so nobody can respond to it.',
    ),
  ).toBeVisible();
  controls.ownership = 'checking';
  second.rerender(tab());
  expect(
    screen.queryByRole('button', { name: 'Only you · 1' }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByText(
      'Only you can see this note, so nobody can respond to it.',
    ),
  ).not.toBeInTheDocument();
});

test('paging cannot restore private owner cards while the independent ownership check is unavailable', async () => {
  controls.generation = 1;
  controls.ownership = 'unavailable';
  controls.fetch.mockResolvedValue(ownerPage());
  render(tab());
  await act(async () => {});
  fireEvent.click(screen.getByRole('link', { name: 'Show older notes' }));
  await act(async () => {});
  expect(
    screen.queryByText(
      'Only you can see this note, so nobody can respond to it.',
    ),
  ).not.toBeInTheDocument();
});

test('a failed signed-in check offers one retry and the recovered paging link keeps a clean query', async () => {
  controls.generation = 1;
  controls.ownership = 'not-owner';
  controls.fetch
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({ ...notesPage(23, 10, '14'), reader: 'delegator' });
  render(tab());
  expect(await screen.findByText('We could not load the notes.')).toBeVisible();
  expect(screen.getAllByRole('button', { name: 'Try again' })).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByText(/You delegate to this DRep/)).toBeVisible();
  expect(
    screen.getByRole('link', { name: 'Show older notes' }),
  ).toHaveAttribute('href', `${path}?page=2`);
});

test('loading retains three narrow placeholders and three additional wide placeholders', () => {
  controls.fetch.mockReturnValue(new Promise(() => {}));
  const { container } = render(
    <NextIntlClientProvider
      locale="en"
      timeZone="UTC"
      messages={{ ...en, profileNotes }}
    >
      <ProfileNotesTab
        drepId="drep-test"
        profileId={7}
        author="Ada"
        opening={null}
      />
    </NextIntlClientProvider>,
  );
  expect(screen.getByText('Loading notes…')).toBeVisible();
  expect(container.querySelectorAll('[data-note-placeholder]')).toHaveLength(6);
});

test('confirmed card deletion removes the note and chips immediately while authoritative refresh is still pending', async () => {
  controls.generation = 1;
  const page = {
    ...notesPage(7, 2, null, 2),
    reader: 'owner' as const,
    total: 3,
    sharingCounts: { everyone: 1, delegators: 1, myself: 1 },
  };
  page.notes[1].sharing = 'delegators';
  controls.fetch
    .mockResolvedValueOnce(page)
    .mockImplementation(() => new Promise(() => {}));
  vi.mocked(deleteNote).mockResolvedValue(undefined);
  render(tab(page));
  fireEvent.click(
    await screen.findByRole('button', { name: 'Delete: Note 7' }),
  );
  const dialog = await screen.findByRole('dialog');
  expect(deleteNote).not.toHaveBeenCalled();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Delete note' }));
  expect(await screen.findByText('Note deleted.')).toBeVisible();
  expect(
    screen.queryByRole('article', { name: 'Note 7' }),
  ).not.toBeInTheDocument();
  expect(screen.getByText('Showing 1 of 1')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Everyone · 0' })).toBeVisible();
  expect(
    screen.getByRole('button', { name: 'Delegators only · 1' }),
  ).toBeVisible();
  expect(screen.getByRole('button', { name: 'Only you · 1' })).toBeVisible();
  expect(deleteNote).toHaveBeenCalledExactlyOnceWith(7, 1);
  expect(screen.getByText('Note deleted.')).not.toHaveFocus();
});

test('the deletion banner from Edit or Manage is shown once, not on every later visit to Notes', async () => {
  controls.generation = 1;
  setDraftOwner('stake_banner', 0);
  const page = { ...notesPage(7, 2, null, 2), reader: 'owner' as const };
  controls.fetch.mockResolvedValue(page);
  keepNoteDeleteReceipt('drep-test', { id: 9, title: 'Gone note' });
  const first = render(tab(page));
  expect(await screen.findByText('Note deleted.')).toBeVisible();
  first.unmount();
  render(tab(page));
  expect(await screen.findByRole('article', { name: 'Note 7' })).toBeVisible();
  expect(screen.queryByText('Note deleted.')).not.toBeInTheDocument();
  setDraftOwner(null, 0);
});
