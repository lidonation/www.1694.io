import { expect, test, vi } from 'vitest';
import { noteDetailGraph } from '@/lib/noteDetailPage';
import { noteNodeId, noteSubject } from '@/lib/noteStructuredData';
import type { ReadableNote } from '@/services/requests/getNoteDetail';
import publicSeo from '../../../cypress/fixtures/publicSeo.json';

vi.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string) => key,
}));

const { id: drepId, lookupId } = publicSeo;
const site = 'https://www.1694.io';
const id = `${site}/dreps/${lookupId}/notes/7#note`;
const complete: ReadableNote = {
  id: 7,
  author: { drepId: 7, voterId: null },
  title: 'Why I voted yes',
  content: 'The secret body',
  visibility: 'everyone',
  createdAt: '2026-10-03T08:00:00.000Z',
  publishedAt: '2026-10-05T09:30:00.000Z',
  editedAt: '2026-10-06T10:00:00.000Z',
  language: 'sw',
  tag: ['Treasury', ' ', ' Budget', 'treasury'],
  links: [],
  uploads: [],
};

/** The nodes a page publishes, read back from its JSON as a crawler does. */
async function published(changes: Partial<ReadableNote> = {}) {
  const graph = await noteDetailGraph('de', '7', {
    author: { id: drepId, profileId: 7, name: 'Ada' },
    opening: { status: 'readable', note: { ...complete, ...changes } },
  });
  return graph && JSON.parse(JSON.stringify(graph))['@graph'];
}

test('a public note is an article by its DRep, with its dates, language and tags', async () => {
  const [webpage, , article] = await published();
  expect(webpage).toMatchObject({
    '@id': `${site}/de/dreps/${drepId}/notes/7`,
    mainEntity: { '@id': id },
  });
  expect(article).toStrictEqual({
    '@type': 'Article',
    '@id': id,
    headline: 'Why I voted yes',
    author: { '@id': `${site}/dreps/${lookupId}#drep` },
    datePublished: '2026-10-05T09:30:00.000Z',
    dateModified: '2026-10-06T10:00:00.000Z',
    inLanguage: 'sw',
    keywords: ['Treasury', 'Budget'],
  });
});

test('an unedited note without a language or tags leaves those fields out', async () => {
  const [, , article] = await published({
    editedAt: null,
    language: undefined,
    tag: [],
  });
  expect(Object.keys(article)).toEqual([
    '@type',
    '@id',
    'headline',
    'author',
    'datePublished',
  ]);
});

test('sharing a saved draft is not an edit, so the article has no edit date', async () => {
  for (const editedAt of [
    '2026-10-04T10:00:00.000Z',
    '2026-10-05T09:29:59.999Z',
    complete.publishedAt,
  ]) {
    const [, , article] = await published({ editedAt });
    expect(article).not.toHaveProperty('dateModified');
  }
});

test('a note without a recorded publication date uses the day it was written', async () => {
  const [, , article] = await published({ publishedAt: null });
  expect(article.datePublished).toBe(complete.createdAt);
});

test.each(['delegators', 'myself'] as const)(
  'a note for %s is described neither by the builder nor by the page',
  async (visibility) => {
    expect(noteSubject({ ...complete, visibility }, drepId)).toBeNull();
    expect(await published({ visibility })).toBeNull();
  },
);

test('a note keeps one ID for every form of its author, and has none without a DRep', () => {
  expect(noteNodeId(drepId, 7)).toBe(id);
  expect(noteNodeId(lookupId, 7)).toBe(id);
  for (const author of ['drep_always_abstain', 'not-a-drep']) {
    expect(noteNodeId(author, 7)).toBeNull();
    expect(noteSubject(complete, author)).toBeNull();
  }
});
