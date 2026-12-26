import { describe, expect, test } from 'vitest';
import { MAX_RESULT_CHARACTERS } from '../../../../packages/agent-tools/src/tool';
// Recorded from api.1694.io on 26 December 2026. Of the constitution, only the
// preamble, article II and sections 1 and 2.6 of appendix I kept their text.
import recorded from './fixtures/civicResponses.json';
import { run, siteUrl } from './runRecorded';

const { constitution, constitutionVersion: version, history } = recorded;
const page = `${siteUrl}/learn/cardano-governance-constitution`;
const get = (input: object = {}, change: object = {}, about: object = {}) =>
  run('get_constitution', input, {
    constitution: { ...constitution, ...about },
    'constitution/versions/2.4': { ...version, ...change },
  });
const fits = (result: unknown) =>
  expect(JSON.stringify(result).length).toBeLessThanOrEqual(
    MAX_RESULT_CHARACTERS,
  );

describe('get_constitution', () => {
  test('lists the parts of the version in force', async () => {
    const { result } = await get();
    fits(result);
    expect(result).toMatchObject({
      url: page,
      network: 'mainnet',
      version: 'Cardano Constitution 2 (v2.4)',
      inForceSinceEpoch: 609,
      matchesChain: true,
    });
    const parts = result?.parts as { id: string; title: string }[];
    expect(parts.map(({ id }) => id)).toEqual(
      version.text.parts.map(({ slug }) => slug),
    );
    expect(parts[3].title).toBe('ARTICLE II. COMMUNITY AND GOVERNANCE');
    expect(result).not.toHaveProperty('text');
  });

  test('lists every section of a part, even of the longest one', async () => {
    const { result } = await get({ section: 'Appendix-I' });
    fits(result);
    expect(result?.url).toBe(`${page}#appendix-i`);
    expect((result?.sections as { id: string }[]).map(({ id }) => id)).toEqual(
      version.text.parts
        .find(({ slug }) => slug === 'appendix-i')
        ?.sections.map(({ slug }) => slug),
    );
  });

  test('the pages of a section hold its exact words', async () => {
    const section = 'appendix-i-1';
    const first = await get({ section });
    const pages = first.result?.pages as number;
    expect(pages).toBeGreaterThan(1);
    const read = [];
    for (let at = 1; at <= pages; at += 1) {
      const { result } = await get({ section, page: at });
      fits(result);
      expect(result).toMatchObject({ page: at, pages });
      read.push(result?.text as string);
    }
    const blocks = version.text.parts.flatMap(({ sections }) =>
      sections.flatMap(({ slug, blocks }) => (slug === section ? blocks : [])),
    );
    const words = (text: string) => text.split(/\s+/).filter(Boolean);
    expect(words(read.join(' '))).toEqual(
      words(
        blocks
          .map((block) =>
            'marker' in block ? `${block.marker} ${block.text}` : block.text,
          )
          .join(' '),
      ),
    );
    expect((await get({ section, page: pages + 1 })).outcome).toMatchObject({
      status: 'error',
      error: {
        code: 'invalid_input',
        message: expect.stringContaining('pages'),
      },
    });
  });

  test('a part with one section is read at once, and links to a heading that exists', async () => {
    const { result } = await get({ section: 'preamble' });
    expect(result).toMatchObject({
      url: `${page}#preamble`,
      section: { id: 'preamble-intro', title: 'PREAMBLE' },
      page: 1,
      text: expect.stringMatching(/^Cardano is a decentralized ecosystem/),
    });
    const section = await get({ section: 'article-ii-section-7' });
    expect(section.result?.url).toBe(`${page}#article-ii-section-7`);
  });

  test('a line longer than a page is split between words', async () => {
    const long = 'guardrail "one" '.repeat(300).trim();
    const text = {
      parts: [
        {
          slug: 'preamble',
          label: 'Preamble',
          title: null,
          sections: [
            {
              slug: 'preamble-intro',
              title: null,
              blocks: [{ type: 'paragraph', text: long }],
            },
          ],
        },
      ],
    };
    const { result } = await get({ section: 'preamble' }, { text });
    fits(result);
    expect(long.startsWith(result?.text as string)).toBe(true);
    expect(result?.text).toMatch(/(guardrail|"one")$/);
  });

  test('names the parts when the section is not known', async () => {
    const { outcome } = await get({ section: 'article-ix' });
    expect(outcome).toMatchObject({
      status: 'error',
      error: {
        code: 'invalid_input',
        message: expect.stringContaining('article-iv, appendix-i'),
      },
    });
  });

  test('says when the text differs from the one on chain', async () => {
    const { result } = await get({}, { textCheck: 'mismatch' });
    expect(result?.matchesChain).toBe(false);
  });

  test.each([
    ['the ledger did not confirm a version', {}, { inForceVersionId: null }],
    ['the text could not be read', { text: null }, {}],
    ['the text could not be checked', { textCheck: 'unreachable' }, {}],
  ])('fails when %s', async (_, change, about) => {
    expect((await get({}, change, about)).outcome).toMatchObject({
      status: 'error',
      error: { code: 'unavailable' },
    });
  });

  test('refuses the text of another version', async () => {
    expect((await get({}, { id: 'interim' })).outcome).toMatchObject({
      error: { code: 'malformed_response' },
    });
    const anchor = { ...version.anchor, hash: '0'.repeat(64) };
    expect((await get({}, { anchor })).outcome).toMatchObject({
      error: { code: 'malformed_response' },
    });
  });
});

describe('get_cip1694_history', () => {
  const read = (input: object, answer: object = history) =>
    run('get_cip1694_history', input, { 'cip1694/history': answer });

  test('gives four comments with their author, date and address', async () => {
    const { result, requests } = await read({});
    fits(result);
    expect(requests).toEqual([{ path: 'cip1694/history', query: { page: 1 } }]);
    expect(result).toMatchObject({
      url: `${siteUrl}/learn/cip-1694`,
      total: 753,
      page: 1,
      pages: 189,
    });
    const comments = result?.comments as object[];
    expect(comments).toHaveLength(4);
    // A short comment is whole; what it does not need goes to the others.
    expect(comments[0]).toEqual({
      kind: 'conversation',
      author: 'Kronoshus',
      writtenAt: '2022-11-20T18:10:31Z',
      body: { text: history.comments[0].body, cut: false },
      originalUrl: history.comments[0].url,
    });
    expect(comments[1]).toMatchObject({ body: { cut: true } });
  });

  test('five pages come from one page of the API, without a gap', async () => {
    const seen = [];
    for (const page of [1, 2, 3, 4, 5]) {
      const { result, requests } = await read({ page });
      fits(result);
      expect(requests[0].query).toEqual({ page: 1 });
      seen.push(
        ...(result?.comments as { originalUrl: string }[]).map(
          ({ originalUrl }) => originalUrl,
        ),
      );
    }
    expect(seen).toEqual(history.comments.map(({ url }) => url));
    expect((await read({ page: 6 })).requests[0].query).toEqual({ page: 2 });
  });

  test('comments full of quotes and line breaks still fit', async () => {
    const comments = history.comments.map((comment) => ({
      ...comment,
      author: 'a'.repeat(39),
      body: '"\\\n\u0001'.repeat(500),
    }));
    const { outcome, result } = await read({}, { ...history, comments });
    expect(outcome.status).toBe('ok');
    fits(result);
  });

  test('a page after the last one is empty, and a failed read is an error', async () => {
    const last = await read(
      { page: 190 },
      { ...history, page: 38, comments: [] },
    );
    expect(last.result).toMatchObject({ comments: [], total: 753 });
    expect((await run('get_cip1694_history', {})).outcome).toMatchObject({
      status: 'error',
      error: { code: 'unavailable' },
    });
  });
});
