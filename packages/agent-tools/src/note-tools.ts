import { z } from 'zod';
import {
  cutText,
  cutTextSchema,
  drepName,
  drepNameShape,
  drepNameSource,
  oneLine,
  pageUrlSchema,
} from './fields';
import { pageInput, pageShape } from './paging';
import { defineTool, roomIn } from './tool';
import { readOrNull, ToolError } from './tool-error';
import type { PublicFetcher } from './public-fetcher';

/** The API always sends this many rows; a result has room for half of them. */
const API_PAGE_SIZE = 10;
const PAGE_SIZE = 5;
const PAGES_PER_READ = API_PAGE_SIZE / PAGE_SIZE;

const annotations = { readOnly: true, untrustedContent: true } as const;
const count = z.int().nonnegative();
const noteId = z.int().positive();
const timestamp = z.iso.datetime();

const day = (at: string) => at.slice(0, 10);

/**
 * Sharing a saved draft also counts as an edit to the API, at the moment it is
 * published or just before, but no reader saw an earlier version.
 */
const editedOn = (publishedAt: string, editedAt: string | null) =>
  editedAt && Date.parse(editedAt) > Date.parse(publishedAt)
    ? day(editedAt)
    : undefined;

/** The DRep ID. A note without one has no page, on the site either. */
const voterId = z.string().trim().min(1);

const authorShape = z
  .object({ id: z.string(), ...drepNameShape })
  .describe('The DRep who wrote it.');
/** The list has only names that match the chain, and does not say why not. */
const listedAuthorShape = authorShape.extend({
  name: drepNameShape.name.describe(
    'Null when no name matching the chain was read. get_note may have one.',
  ),
});
const editedOnShape = z
  .string()
  .optional()
  .describe('Absent when it was not edited since it was shared.');

const listResponse = z.object({
  total: count,
  pageSize: z.literal(API_PAGE_SIZE),
  notes: z.array(
    z.object({
      id: noteId,
      title: z.string(),
      // A read without a sign-in has no other notes. If it does, trust none.
      sharing: z.literal('everyone'),
      publishedAt: timestamp,
      editedAt: timestamp.nullable(),
      responseCount: count,
      author: z.object({ voterId, displayName: z.string() }),
    }),
  ),
});

export const listNotes = defineTool({
  name: 'list_notes',
  description:
    'Lists the notes that Cardano DReps wrote on 1694.io and share with everyone, newest first, five per page. Notes for delegators only and private notes are not in it. Use get_note for the text. A note has its page at /dreps/{author.id}/notes/{id}, after the language in the address.',
  annotations,
  input: z.object({ page: pageInput }),
  output: z.object({
    url: pageUrlSchema,
    ...pageShape,
    notes: z.array(
      z.object({
        id: noteId,
        title: z.string(),
        author: listedAuthorShape,
        publishedOn: z.string(),
        editedOn: editedOnShape,
        responses: count,
      }),
    ),
  }),
  read: ({ page }, api) =>
    api.get(['notes', 'all'], listResponse, {
      page: Math.ceil(page / PAGES_PER_READ),
    }),
  project(raw, { input, pageUrl }) {
    const start = ((input.page - 1) % PAGES_PER_READ) * PAGE_SIZE;
    const rows = raw.notes.slice(start, start + PAGE_SIZE);
    const result = (titleLimit: number, nameLimit: number) => ({
      url: pageUrl('dreps', 'notes'),
      total: raw.total,
      page: input.page,
      pages: Math.ceil(raw.total / PAGE_SIZE),
      notes: rows.map(({ author, ...note }) => {
        const id = author.voterId;
        const name = author.displayName.trim();
        // The API gives a name only when it matches the chain, else the ID.
        const named = name && name !== id;
        return {
          id: note.id,
          title: oneLine(note.title, titleLimit),
          author: named
            ? { id, name: oneLine(name, nameLimit), verified: true }
            : { id, name: null },
          publishedOn: day(note.publishedAt),
          editedOn: editedOn(note.publishedAt, note.editedAt),
          responses: note.responseCount,
        };
      }),
    });
    // Titles and names share the room that is left, so a full page always fits.
    const room = Math.floor(roomIn(result(0, 0)) / Math.max(rows.length, 1));
    const nameLimit = Math.min(Math.floor(room / 3), 30);
    return result(Math.min(room - nameLimit, 100), nameLimit);
  },
});

const noteResponse = z.union([
  // For delegators only: the API gives the author, and we do not pass it on.
  z.object({ status: z.literal('for_delegators') }).transform(() => null),
  z.object({
    id: noteId,
    title: z.string(),
    content: z.string(),
    visibility: z.enum(['everyone', 'delegators', 'myself']),
    publishedAt: timestamp.nullish(),
    createdAt: timestamp,
    editedAt: timestamp.nullable(),
    author: z.object({ voterId }),
  }),
]);

/** A note that everyone may read; any other counts as not found. */
export async function readPublicNote(id: number, api: PublicFetcher) {
  const note = await api.get(['notes', String(id), 'single'], noteResponse);
  if (note?.visibility !== 'everyone') throw new ToolError('not_found');
  return note;
}

export const getNote = defineTool({
  name: 'get_note',
  description:
    'Gives one note that a Cardano DRep wrote on 1694.io: its author, dates and text. Only notes shared with everyone can be read. A note for delegators only or a private note is not found, even for its owner. Use list_notes to find the ID.',
  annotations,
  input: z.object({
    id: noteId
      .max(2_147_483_647)
      .describe('Note ID. The address of its page ends in it.'),
  }),
  output: z.object({
    url: pageUrlSchema,
    id: noteId,
    title: z.string(),
    author: authorShape,
    publishedOn: z.string(),
    editedOn: editedOnShape,
    unavailable: z
      .array(z.enum(['author.name']))
      .optional()
      .describe('Parts that could not be read now. They may exist.'),
    text: cutTextSchema.describe('As written, in Markdown or HTML.'),
  }),
  async read({ id }, api) {
    const note = await readPublicNote(id, api);
    const author = await readOrNull(
      api.get(
        ['dreps', note.author.voterId, 'voter'],
        z.object(drepNameSource),
      ),
    );
    return { note, author };
  },
  project({ note, author }, { pageUrl }) {
    const id = note.author.voterId;
    const { name, verified } = author ? drepName(author) : { name: null };
    const publishedAt = note.publishedAt ?? note.createdAt;
    const result = {
      url: pageUrl('dreps', id, 'notes', String(note.id)),
      id: note.id,
      title: oneLine(note.title, 160),
      author: { id, name: name && oneLine(name, 40), verified },
      publishedOn: day(publishedAt),
      editedOn: editedOn(publishedAt, note.editedAt),
      unavailable: author ? undefined : ['author.name' as const],
    };
    const room = roomIn({ ...result, text: { text: '', cut: false } });
    return { ...result, text: cutText(note.content.trim(), room) };
  },
});
