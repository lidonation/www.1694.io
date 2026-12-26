import { bech32 } from 'bech32';
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, expect, test, vi } from 'vitest';
import messagesCatalog from '../../../messages/en.json';
import {
  NoteAuthorRow,
  NoteReading,
} from '@/components/dreps/notes/NoteReading';
import type { ReadableNote } from '@/services/requests/getNoteDetail';
const messages = messagesCatalog.noteDetail;
const handleState = vi.hoisted(() => ({ handle: null as string | null }));
vi.mock('@/hooks/useVisibleAdaHandle', () => ({
  useVisibleAdaHandle: (id: string | null) => ({
    ref: () => {},
    result: id && handleState.handle ? { handle: handleState.handle } : null,
    status: 'settled',
  }),
}));
vi.mock('@/navigation', () => ({
  Link: ({ children, href, ...props }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
const author = { id: 'drep1author', profileId: 7, name: 'Ada Lovelace' };
const fileId = 'c7ecb0d1-1b14-4fc2-b1c0-411f0deafdb1';
const filename =
  'A very very very long report file name with unicode and a retained suffix.pdf';
const note: ReadableNote = {
  id: 8,
  author: { drepId: 7, voterId: author.id },
  title: 'The vote explained',
  content: '## Why\n\nIn the original language.',
  language: 'sw',
  createdAt: '2026-11-20T00:00:00.000Z',
  editedAt: '2026-11-21T00:00:00.000Z',
  visibility: 'everyone',
  tag: ['Treasury'],
  links: [{ text: 'Read the source', url: 'https://example.org/report' }],
  uploads: [
    {
      id: 1,
      publicId: fileId,
      name: filename,
      mediaType: 'application/pdf',
      sizeBytes: 1200000,
      url: `/attachments/files/${fileId}`,
    },
    {
      id: 2,
      publicId: fileId,
      name: 'Chart.png',
      caption: 'Voting power over time',
      mediaType: 'image/png',
      sizeBytes: 120,
      url: `/attachments/files/${fileId}`,
    },
  ],
};
beforeEach(() => {
  window.__1694_PUBLIC_ENV__ = { apiBase: 'https://api.1694.io' };
});
function view(
  sharing: ReadableNote['visibility'] = 'everyone',
  changes: Partial<ReadableNote> = {},
) {
  return render(
    <NextIntlClientProvider
      locale="en"
      timeZone="UTC"
      messages={{
        noteDetail: messages,
        ui: messagesCatalog.ui,
        directory: messagesCatalog.directory,
      }}
    >
      <NoteReading
        author={author}
        note={{ ...note, visibility: sharing, ...changes }}
      />
    </NextIntlClientProvider>,
  );
}
test('the date is when the note was shared, or written if it never was', () => {
  const shown = (publishedAt: string | null) => {
    const { container, unmount } = view('everyone', { publishedAt });
    const date = container.querySelector('header time');
    const read = [date?.getAttribute('datetime'), date?.textContent];
    unmount();
    return read;
  };
  expect(shown('2026-11-21T12:00:00.000Z')).toEqual([
    '2026-11-21T12:00:00.000Z',
    'Nov 21, 2026',
  ]);
  expect(shown(null)).toEqual([note.createdAt, 'Nov 20, 2026']);
});
test('sharing a saved draft does not show an edit date, a later edit does', () => {
  const publishedAt = '2026-11-21T12:00:00.001Z';
  const dates = (editedAt: string) => {
    const { container, unmount } = view('everyone', { publishedAt, editedAt });
    const count = container.querySelectorAll('header time').length;
    unmount();
    return count;
  };
  expect(dates('2026-11-21T12:00:00.000Z')).toBe(1);
  expect(dates(publishedAt)).toBe(1);
  expect(dates('2026-11-21T12:00:00.002Z')).toBe(2);
});
test('each tag is shown once and a blank one never', () => {
  view('everyone', { tag: ['Treasury', ' ', ' Budget', 'treasury'] });
  const tags = screen.getByRole('region', { name: 'Tags' });
  expect(
    within(tags)
      .getAllByRole('listitem')
      .map((tag) => tag.textContent),
  ).toEqual(['Treasury', 'Budget']);
});
test('one h1 and reading order, original-language prose, images and file data, links with visible host', () => {
  const { container } = view();
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  expect(screen.getByRole('heading', { level: 4, name: 'Why' })).toBeVisible();
  expect(container.querySelector('[lang="sw"][translate="no"]')).not.toBeNull();
  expect(
    screen.getByText('Voting power over time', { selector: 'figcaption' }),
  ).toBeVisible();
  expect(
    screen.getByRole('img', { name: 'Voting power over time' }),
  ).toHaveAttribute('crossorigin', 'use-credentials');
  expect(
    screen.getByRole('link', { name: `Download ${filename}` }),
  ).toHaveAttribute('href', `https://api.1694.io/attachments/files/${fileId}`);
  expect(screen.getByText(filename)).toHaveClass('sr-only');
  expect(screen.getByText(filename).previousElementSibling).toHaveAttribute(
    'aria-hidden',
    'true',
  );
  expect(
    screen.getByText(filename).previousElementSibling?.textContent,
  ).toContain('…');
  expect(screen.getByText('application/pdf · 1.2 MB')).toBeVisible();
  expect(screen.getByText('example.org')).toBeVisible();
  const text = container.textContent!;
  for (const [first, second] of [
    ['The vote explained', 'Ada Lovelace'],
    ['In the original language.', 'Attachments'],
    ['Attachments', 'Links'],
    ['Links', 'Tags'],
  ])
    expect(text.indexOf(first)).toBeLessThan(text.indexOf(second));
});
test("the author's link opens their Timeline tab, like every other DRep link", () => {
  view();
  expect(screen.getByRole('link', { name: 'View profile' })).toHaveAttribute(
    'href',
    '/dreps/drep1author/timeline',
  );
});
test('small files keep a meaningful localized size instead of 0 MB', () => {
  render(
    <NextIntlClientProvider
      locale="en"
      timeZone="UTC"
      messages={{
        noteDetail: messages,
        ui: messagesCatalog.ui,
        directory: messagesCatalog.directory,
      }}
    >
      <NoteReading
        author={author}
        note={{ ...note, uploads: [{ ...note.uploads[0], sizeBytes: 3400 }] }}
      />
    </NextIntlClientProvider>,
  );
  expect(screen.getByText('application/pdf · 3.4 kB')).toBeVisible();
});
test.each([
  ['everyone', 'Everyone, signed in or not.'],
  [
    'delegators',
    'Wallets that delegate to Ada Lovelace when they open it, after signing in. Nobody else sees its title or text.',
  ],
  [
    'myself',
    'Only you. It is a private draft: nobody else can open it, and it is not on your Timeline.',
  ],
] as const)('audience card for %s', (sharing, sentence) => {
  view(sharing);
  expect(screen.getByText(sentence)).toBeVisible();
  expect(screen.getByRole('complementary')).toHaveAccessibleName(
    'Who can read this',
  );
});

test('audience precedes conversation in source order; private notes have no conversation controls', () => {
  const { container } = view('myself');
  const text = container.textContent!;
  expect(text.indexOf('Tags')).toBeLessThan(text.indexOf('Who can read this'));
  expect(text.indexOf('Who can read this')).toBeLessThan(
    text.indexOf(
      'Only you can see this note, so there are no reactions or responses',
    ),
  );
  expect(
    screen.queryByRole('button', { name: /sign in to respond/i }),
  ).toBeNull();
});

test('an unnamed verified author shows the handle without changing the profile link', () => {
  handleState.handle = 'ada@drep';
  const id = bech32.encode(
    'drep',
    bech32.toWords(new Uint8Array(28).fill(1)),
    200,
  );
  const result = render(
    <NextIntlClientProvider
      locale="en"
      messages={{
        noteDetail: messages,
        ui: messagesCatalog.ui,
        directory: messagesCatalog.directory,
      }}
    >
      <NoteAuthorRow author={{ ...author, id, publishedName: null }} />
    </NextIntlClientProvider>,
  );
  expect(screen.getByText('ADA Handle $ada@drep')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'View profile' })).toHaveAttribute(
    'href',
    `/dreps/${id}/timeline`,
  );
  result.unmount();
  handleState.handle = null;
});

test('author ID copy control copies only the full ID', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
  render(
    <NextIntlClientProvider
      locale="en"
      messages={{
        noteDetail: messages,
        ui: messagesCatalog.ui,
        directory: messagesCatalog.directory,
      }}
    >
      <NoteAuthorRow author={author} />
    </NextIntlClientProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: /Copy DRep ID/ }));
  await waitFor(() => expect(writeText).toHaveBeenCalledWith(author.id));
  vi.unstubAllGlobals();
});
