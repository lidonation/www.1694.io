import { z } from 'zod';
import {
  avatar,
  column,
  ogFrame,
  row,
  spacer,
  statusChip,
  title,
} from '../kit';
import { ogText } from '../og-text';
import { defineOgType } from '../og-type';
import {
  NOTE_OG_THROTTLE_MS,
  OG_DEFAULT_LOCALE,
  type OgLocale,
} from '../queue';
import {
  canonicalDRepId,
  drepDisplayName,
  drepRecord,
  shortDRepId,
  type DRepRecord,
} from './drep';

/**
 * Public DRep note preview images (#800), drawn to the Penpot board "OG —
 * Public note" (#790): the author's initials, a "Note" chip, the note title,
 * and the author DRep's name with the publication date. Only notes visible
 * to everyone get an image; the backend queues a render on every publish,
 * edit, visibility change and deletion, and a note that is no longer public
 * loses its stored image so the page falls back to the branded card.
 */

export const NOTE_OG = 'note';

/** The slice of an anonymous `GET /notes/:id/single` the image shows. */
export const publicNote = z.object({
  id: z.number().int().positive(),
  title: z.string(),
  visibility: z.string(),
  createdAt: z.string(),
  author: z.object({ voterId: z.string().nullable() }),
});
export type PublicNote = z.infer<typeof publicNote>;

/** Exactly what the image draws; the hash covers this and nothing else. */
export type NoteOg = {
  title: string;
  author: string;
  /** Publication date as printed, e.g. `18 Dec 2026` (UTC). */
  date: string;
};

/** Note ids are PostgreSQL integer keys, spelled without leading zeros. */
export const isNoteOgId = (id: string) =>
  /^[1-9]\d{0,9}$/.test(id) && Number(id) <= 2147483647;

const publishedOn = (date: Date, locale: OgLocale) =>
  new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);

/** The figure model, or null for anything that is not a public note. */
export function noteOg(
  note: PublicNote,
  author: DRepRecord | null,
  locale: OgLocale = OG_DEFAULT_LOCALE,
): NoteOg | null {
  if (note.visibility !== 'everyone') return null;
  const published = new Date(note.createdAt);
  if (Number.isNaN(published.getTime())) return null;
  const voterId = note.author.voterId
    ? canonicalDRepId(note.author.voterId)
    : null;
  let name = 'DRep';
  if (author) name = drepDisplayName(author, locale);
  else if (voterId) name = shortDRepId(voterId);
  return {
    title: note.title.trim() || ogText(locale)('note.chip'),
    author: name,
    date: publishedOn(published, locale),
  };
}

export function renderNote(data: NoteOg, locale: OgLocale = OG_DEFAULT_LOCALE) {
  const t = ogText(locale);
  return ogFrame({
    section: t('note'),
    children: [
      row(
        avatar({ name: data.author, size: 64 }),
        column(
          statusChip(t('note.chip'), 'info'),
          title(data.title, `${data.author} · ${data.date}`),
        ),
      ),
      spacer(),
    ],
  });
}

/** Where the worker reads public notes: the backend API, signed out. */
export type NoteReader = {
  /** The note as an anonymous reader sees it; null when it is not readable. */
  note(id: string): Promise<PublicNote | null>;
  /** The author's public DRep record; null when the gateway has none. */
  author(voterId: string): Promise<DRepRecord | null>;
  /** Notes on the signed-out global list, for the backfill. */
  listedIds(): Promise<string[]>;
};

const READ_TIMEOUT_MS = 15_000;
/** The global list's fixed page size is 10: this bounds the backfill at 10,000. */
const MAX_LIST_PAGES = 1_000;
const notesPage = z.object({
  notes: z.array(z.object({ id: z.number().int().positive() })),
  totalPages: z.number().int().nonnegative(),
});

/**
 * Reads the backend's public API at `OG_SOURCE_API_URL` with no session, so
 * the image never shows more than a signed-out visitor can read. A 403/404
 * means not public; any other failure throws, so a backend outage retries
 * instead of deleting a stored image.
 */
export function backendNoteReader(
  base = () => process.env.OG_SOURCE_API_URL,
  fetcher: typeof fetch = fetch,
): NoteReader {
  const get = async (path: string) => {
    const root = base()?.replace(/\/$/, '');
    if (!root) throw new Error('OG_SOURCE_API_URL is not configured');
    const response = await fetcher(`${root}${path}`, {
      headers: { Accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(READ_TIMEOUT_MS),
    });
    if (response.status === 403 || response.status === 404) return null;
    if (!response.ok)
      throw new Error(`GET ${path} answered ${response.status}`);
    return response.json() as Promise<unknown>;
  };
  return {
    async note(id) {
      const body = await get(`/notes/${encodeURIComponent(id)}/single`);
      // Delegator-only notes answer 200 with a teaser, not the note.
      if (body === null || (body as { status?: unknown }).status) return null;
      return publicNote.parse(body);
    },
    async author(voterId) {
      const body = await get(`/dreps/${encodeURIComponent(voterId)}/voter`);
      return body === null ? null : drepRecord.parse(body);
    },
    async listedIds() {
      const ids = new Set<string>();
      for (let page = 1; page <= MAX_LIST_PAGES; page++) {
        const body = await get(`/notes/all?page=${page}`);
        if (body === null) break;
        const parsed = notesPage.parse(body);
        for (const note of parsed.notes) ids.add(String(note.id));
        if (page >= parsed.totalPages) break;
      }
      return [...ids];
    },
  };
}

export function noteType(reader: NoteReader = backendNoteReader()) {
  return defineOgType<NoteOg>({
    type: NOTE_OG,
    async source(id) {
      if (!isNoteOgId(id)) return null;
      const note = await reader.note(id);
      if (!note || note.id !== Number(id) || note.visibility !== 'everyone')
        return null;
      const voterId = note.author.voterId;
      const author = voterId ? await reader.author(voterId) : null;
      if (!noteOg(note, author)) return null;
      return (locale) => noteOg(note, author, locale);
    },
    hashInput: (data) => data,
    cadence: {
      throttleMs: NOTE_OG_THROTTLE_MS,
      removeWhenMissing: true,
    },
    backfillIds: () => reader.listedIds(),
    render: renderNote,
  });
}
