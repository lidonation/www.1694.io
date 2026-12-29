// @vitest-environment node
import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderToPipeableStream } from 'react-dom/server';
import { PassThrough } from 'node:stream';
import { readFileSync } from 'node:fs';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../messages/en.json';
import { parseCip } from '@/lib/cip1694/markdown';
import { loadCip } from '@/lib/cip1694/source';
import { loadHistoryPage } from '@/lib/cip1694/history.server';
import type { HistoryPage } from '@/lib/cip1694/history';
import type { CipReaderState } from '@/lib/cip1694/types';
import Page from '@/app/[locale]/learn/cip-1694/page';

vi.mock('next-intl/server', () => ({
  getTranslations: async () => (key: 'home') => messages.cipReader[key],
}));

vi.mock('@/navigation', async (original) => ({
  ...(await original<typeof import('@/navigation')>()),
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock('@/lib/cip1694/source', () => ({ loadCip: vi.fn() }));
vi.mock('@/lib/cip1694/history.server', () => ({
  loadHistoryPage: vi.fn(),
}));

const document = {
  ...parseCip(readFileSync('src/tests/fixtures/cip1694.md', 'utf8')),
  commit: 'a'.repeat(40),
  changedAt: '2026-11-01T12:00:00Z',
  fetchedAt: '2026-11-26T17:00:00Z',
};
const history: HistoryPage = {
  page: 1,
  pageSize: 20,
  total: 753,
  comments: Array.from({ length: 20 }, (_, i) => ({
    id: `conversation:${i}`,
    kind: 'conversation',
    author: 'alice',
    createdAt: '2022-11-18T12:00:00Z',
    body: `Archive comment ${i}`,
    url: `https://github.com/cardano-foundation/CIPs/pull/380#issuecomment-${i}`,
  })),
};
const pending = <T,>() => {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
};

afterEach(() => vi.restoreAllMocks());

for (const [label, state] of [
  ['current', { kind: 'ready', document, stale: false }],
  ['saved', { kind: 'ready', document, stale: true }],
  ['unavailable', { kind: 'error' }],
] satisfies [string, CipReaderState][]) {
  describe(`CIP page with ${label} document`, () => {
    it.each(['success', 'failure'] as const)(
      'streams the reader before the archive settles with %s',
      async (outcome) => {
        const archive = pending<HistoryPage>();
        vi.mocked(loadCip).mockResolvedValue(state);
        vi.mocked(loadHistoryPage).mockReturnValue(archive.promise);
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const output = new PassThrough();
        let html = '';
        let ended = false;
        output.on('data', (chunk) => (html += chunk.toString()));
        output.on('end', () => (ended = true));
        const errors: unknown[] = [];
        const stream = renderToPipeableStream(
          <NextIntlClientProvider
            locale="en"
            timeZone="UTC"
            messages={messages}
          >
            {/* As in the layout. Outside an element React sends nothing until
                every boundary that could still hold <html> has settled. */}
            <main>
              <Page params={Promise.resolve({ locale: 'en' })} />
            </main>
          </NextIntlClientProvider>,
          {
            onError: (error) => {
              errors.push(error);
            },
          },
        );
        stream.pipe(output);
        try {
          await vi.waitFor(
            () => {
              expect(html).toContain('<h1');
              expect(html).toContain('CIP-1694');
              expect(html).toContain('history-of-the-conversation');
              expect(html).toContain('Loading comments');
              expect(html).toContain('role="status"');
              expect(html).toContain(messages.cipHistory.closed);
            },
            { timeout: 5000 },
          );
          expect(html).toMatch(/<section class="cip-history[^"]*"/);
          expect(ended).toBe(false);
          expect(html).not.toContain('Archive comment 0');
          expect(html).not.toContain(messages.cipHistory.errorTitle);
          expect(warn).not.toHaveBeenCalled();
          // The markup describes the comments, so it is sent with them.
          expect(html).not.toContain('application/ld+json');
          // A page without its document never replaces a good saved copy.
          expect(html.includes('data-offline-copy')).toBe(
            state.kind === 'ready',
          );
          if (state.kind === 'ready') {
            expect(html).toContain('id="abstract"');
            expect(html).toContain('We propose a revision of Cardano');
            expect(html).toContain('data-cip-source');
            expect(html).toContain(document.commit);
            expect(html).toContain('2026-11-01T12:00:00Z');
            expect(html).toContain('2026-11-26T17:00:00Z');
            expect(html.includes(messages.cipReader.savedTitle)).toBe(
              state.stale,
            );
          } else {
            expect(html).toContain(messages.cipReader.errorTitle);
            expect(html).not.toContain('data-cip-source');
          }
          if (outcome === 'success') archive.resolve(history);
          else archive.reject(new Error('backend down'));
          await vi.waitFor(() => expect(ended).toBe(true), { timeout: 5000 });
          expect(errors).toEqual([]);
          expect(loadCip).toHaveBeenCalledTimes(1);
          expect(loadHistoryPage).toHaveBeenCalledTimes(1);
          const graphs = [
            ...html.matchAll(
              /<script type="application\/ld\+json">([^<]+)<\/script>/g,
            ),
          ].map(([, json]) => JSON.parse(json)['@graph']);
          expect(graphs).toHaveLength(state.kind === 'ready' ? 1 : 0);
          if (state.kind === 'ready') {
            const [[webpage, trail, article]] = graphs;
            expect(webpage['@type']).toBe('WebPage');
            expect(trail['@type']).toBe('BreadcrumbList');
            expect(article).toMatchObject({
              '@type': 'TechArticle',
              dateCreated: document.created,
              dateModified: document.changedAt,
            });
            // One node for each comment in the HTML, in the same order.
            const shown = [
              ...html.matchAll(/href="([^"]+#issuecomment-\d+)"/g),
            ].map(([, url]) => url);
            expect(shown).toHaveLength(outcome === 'success' ? 20 : 0);
            const described: { url: string }[] = article.comment ?? [];
            expect(described.map(({ url }) => url)).toEqual(shown);
          }
          if (outcome === 'success') {
            expect(html).toContain('Archive comment 0');
            expect(html).toContain('Show the next 20 of 753');
            expect(html).not.toContain(messages.cipHistory.errorTitle);
            expect(warn).not.toHaveBeenCalled();
          } else {
            expect(html).toContain(messages.cipHistory.errorTitle);
            expect(html).toContain(messages.cipHistory.retry);
            expect(warn).toHaveBeenCalledWith(
              'CIP-1694 conversation archive unavailable',
              expect.any(Error),
            );
          }
        } finally {
          archive.resolve(history);
          stream.abort();
          output.destroy();
          vi.mocked(loadCip).mockClear();
          vi.mocked(loadHistoryPage).mockClear();
        }
      },
      15000,
    );
  });
}

describe('CIP page archive request', () => {
  it('starts the archive request without waiting for the document', async () => {
    const source = pending<CipReaderState>();
    const archive = pending<HistoryPage>();
    vi.mocked(loadCip).mockReturnValue(source.promise);
    vi.mocked(loadHistoryPage).mockReturnValue(archive.promise);
    const page = Page({ params: Promise.resolve({ locale: 'en' }) });
    try {
      await vi.waitFor(() => expect(loadCip).toHaveBeenCalledTimes(1));
      expect(loadHistoryPage).toHaveBeenCalledTimes(1);
    } finally {
      source.resolve({ kind: 'error' });
      archive.resolve(history);
      await page;
      vi.mocked(loadCip).mockClear();
      vi.mocked(loadHistoryPage).mockClear();
    }
  });
});
