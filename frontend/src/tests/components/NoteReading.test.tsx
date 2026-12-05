import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, expect, test, vi } from 'vitest';
import messagesCatalog from '../../../messages/en.json';
import { NoteReading } from '@/components/dreps/notes/NoteReading';
import { urls } from '@/constants/urls';
import type { ReadableNote } from '@/services/requests/getNoteDetail';
const messages = messagesCatalog.noteDetail;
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
  urls.baseServerUrl = 'https://api.1694.io';
});
function view(sharing: ReadableNote['visibility'] = 'everyone') {
  return render(
    <NextIntlClientProvider
      locale="en"
      timeZone="UTC"
      messages={{ noteDetail: messages, ui: messagesCatalog.ui }}
    >
      <NoteReading author={author} note={{ ...note, visibility: sharing }} />
    </NextIntlClientProvider>,
  );
}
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
      messages={{ noteDetail: messages, ui: messagesCatalog.ui }}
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
