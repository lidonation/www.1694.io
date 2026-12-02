import { expect, test } from 'vitest';
import {
  notePayload,
  normaliseTag,
  validNoteLink,
  fileProblem,
} from '@/lib/noteComposer';
import { emptyNote } from '@/lib/noteComposer.types';

test('publishing uses the server contract without client identity or Markdown attachments', () => {
  expect(
    notePayload({
      ...emptyNote,
      postTitle: ' A title ',
      postText: 'Some useful text',
      postTag: ['Tag'],
      uploads: [{ id: 8 } as never],
      links: [{ text: 'Source', url: 'https://example.com' }],
    }),
  ).toEqual({
    title: 'A title',
    content: 'Some useful text',
    tag: ['Tag'],
    visibility: 'everyone',
    attachments: [8],
    links: [{ text: 'Source', url: 'https://example.com' }],
  });
});
test('tags collapse whitespace and links require literal HTTPS without credentials', () => {
  expect(normaliseTag('  Town   hall ')).toBe('Town hall');
  for (const url of [
    'http://example.com',
    'javascript:alert(1)',
    '//example.com',
    'https://user:pass@example.com',
  ])
    expect(validNoteLink({ text: 'Source', url })).toBe(false);
  expect(validNoteLink({ text: 'Source', url: 'https://example.com/a' })).toBe(
    true,
  );
});
test('one server file policy accepts GIF and refuses SVG and oversize PDFs', () => {
  expect(
    fileProblem(new File(['gif'], 'ok.gif', { type: 'image/gif' })),
  ).toBeNull();
  expect(
    fileProblem(new File(['svg'], 'bad.svg', { type: 'image/svg+xml' })),
  ).toBe('type');
  expect(
    fileProblem({ size: 14_200_000, type: 'application/pdf' } as File),
  ).toBe('size');
});

test('restored legacy drafts have safe defaults and malformed pending writes cannot lock the form', async () => {
  const { restoredNoteValues, restoredNoteRequest, noteUploadKinds } =
    await import('@/lib/noteComposer');
  expect(
    restoredNoteValues({
      postTitle: 'Legacy title',
      postText: 'A useful body',
      postVisibility: '',
    }),
  ).toMatchObject({
    postTitle: 'Legacy title',
    postVisibility: 'everyone',
    uploads: [],
    links: [],
  });
  expect(restoredNoteRequest({ note: { idempotencyKey: 'bad' } })).toBeNull();
  expect(noteUploadKinds).toBe('PNG, JPG, GIF, WebP, or PDF');
});
