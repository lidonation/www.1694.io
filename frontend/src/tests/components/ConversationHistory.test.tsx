import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { createAgent } from '@ui-sdk/react/agent';
import messages from '../../../messages/en.json';
import { ConversationHistory } from '@/components/learn/ConversationHistory';
import { CommentMarkdown } from '@/components/learn/CommentMarkdown';

beforeEach(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

const comment = (id: number) => ({
  id: `conversation:${id}`,
  kind: 'conversation' as const,
  author: 'alice',
  createdAt: '2022-11-18T12:00:00Z',
  body: `Comment ${id}`,
  url: `https://github.com/cardano-foundation/CIPs/pull/380#issuecomment-${id}`,
});
const page = (n: number) => ({
  page: n,
  pageSize: 20 as const,
  total: 753 as const,
  comments: Array.from({ length: n === 38 ? 13 : 20 }, (_, i) =>
    comment((n - 1) * 20 + i + 1),
  ),
});
function view(initial = page(1)) {
  return render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <ConversationHistory initial={initial} />
    </NextIntlClientProvider>,
  );
}
describe('historical conversation', () => {
  it('links an author to GitHub and says when the account was deleted', () => {
    const [first, second, ...rest] = page(1).comments;
    view({
      ...page(1),
      comments: [first, { ...second, author: '[deleted]' }, ...rest],
    });
    const [named, deleted] = screen.getAllByRole('article');
    expect(within(named).getByRole('link', { name: 'alice' })).toHaveAttribute(
      'href',
      'https://github.com/alice',
    );
    expect(
      within(deleted).getByText(messages.cipHistory.deleted),
    ).toBeVisible();
    expect(within(deleted).getAllByRole('link')).toHaveLength(1);
    expect(named).toHaveAccessibleName('Comment by alice');
    expect(deleted).toHaveAccessibleName('Comment by Deleted account');
  });
  it('escapes raw HTML, rejects dangerous protocols, links mentions and never embeds third-party media', () => {
    const { container } = render(
      <CommentMarkdown
        body={
          '<script>alert(1)</script>\n\n<img src="x" onerror="alert(2)">\n\n[Bad](javascript:alert(1))\n\nHi @alice and `@code`. [Safe](https://example.com) ![Remote](https://evil.test/pixel.png)'
        }
      />,
    );
    expect(container.querySelector('script,img,iframe')).toBeNull();
    expect(container.textContent).toContain('<script>');
    expect(container.textContent).toContain('<img');
    expect(screen.getByRole('link', { name: '@alice' })).toHaveAttribute(
      'href',
      'https://github.com/alice',
    );
    expect(screen.queryByRole('link', { name: '@code' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Bad' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Safe' })).toHaveAttribute(
      'href',
      'https://example.com/',
    );
    expect(screen.getByRole('link', { name: 'Remote' })).toHaveAttribute(
      'href',
      'https://evil.test/pixel.png',
    );
  });
  it('appends one bounded page, keeps existing cards, reports the remaining count and exposes an agent action', async () => {
    const agent = createAgent();
    const fetcher = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify(page(2))));
    view();
    const first = screen.getByText('Comment 1');
    const next = screen.getByRole('button', {
      name: 'Show the next 20 of 753 (733 remaining)',
    });
    expect(
      agent
        .snapshot()
        .some(
          (entry) => entry.label === 'Show the next 20 of 753 (733 remaining)',
        ),
    ).toBe(true);
    fireEvent.click(next);
    await screen.findByText('Comment 40');
    expect(screen.getByText('Comment 1')).toBe(first);
    expect(screen.getAllByRole('article')).toHaveLength(40);
    await waitFor(() =>
      expect(screen.getByText('Comment 21').closest('article')).toHaveFocus(),
    );
    expect(fetcher).toHaveBeenCalledWith(
      '/api/cip1694/history?page=2',
      expect.anything(),
    );
    expect(
      screen.getByRole('button', {
        name: 'Show the next 20 of 753 (713 remaining)',
      }),
    ).toBeInTheDocument();
    expect(
      screen
        .getAllByRole('status')
        .some((node) => node.textContent?.includes('40 of 753 comments shown')),
    ).toBe(true);
    expect(screen.getByText('40 of 753 comments shown')).toHaveTextContent(
      '40 of 753 comments shown',
    );
    fetcher.mockRestore();
  });
  it('retains comments after failure and retries the same page without duplicates', async () => {
    const fetcher = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('', { status: 502 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(page(2))));
    view();
    fireEvent.click(screen.getByRole('button', { name: /Show the next/ }));
    await screen.findByRole('alert');
    expect(screen.getAllByRole('article')).toHaveLength(20);
    fireEvent.click(screen.getByRole('button', { name: /Show the next/ }));
    await screen.findByText('Comment 40');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(fetcher.mock.calls.map((c) => c[0])).toEqual([
      '/api/cip1694/history?page=2',
      '/api/cip1694/history?page=2',
    ]);
    fetcher.mockRestore();
  });
  it('loads the first page after an initial outage and blocks duplicate pending requests', async () => {
    let resolve!: (response: Response) => void;
    const fetcher = vi.spyOn(globalThis, 'fetch').mockImplementation(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    );
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <ConversationHistory initial={null} />
      </NextIntlClientProvider>,
    );
    const retry = screen.getByRole('button', { name: 'Try again' });
    fireEvent.click(retry);
    fireEvent.click(retry);
    expect(fetcher).toHaveBeenCalledTimes(1);
    resolve(new Response(JSON.stringify(page(1))));
    await waitFor(() =>
      expect(screen.getAllByRole('article')).toHaveLength(20),
    );
    fetcher.mockRestore();
  });
});

it('uses original line references for outdated review comments', () => {
  const initial = page(1);
  const review = {
    ...initial.comments[0],
    kind: 'review' as const,
    review: { path: 'CIP-1694/README.md', line: null, originalLine: 42 },
  };
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <ConversationHistory
        initial={{
          ...initial,
          comments: [review, ...initial.comments.slice(1)],
        }}
      />
    </NextIntlClientProvider>,
  );
  expect(
    screen.getByText('Review on CIP-1694/README.md, line 42'),
  ).toBeInTheDocument();
});
it('appends through the short final page, then removes load more', async () => {
  const fetcher = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (input) => {
      const n = Number(
        new URL(String(input), 'https://example.test').searchParams.get('page'),
      );
      return new Response(JSON.stringify(page(n)));
    });
  // Start two pages from the end with every earlier comment already loaded,
  // so the test covers a full page and the short last page without paying
  // for 37 clicks over an ever-growing list.
  const { container } = view({
    ...page(36),
    comments: Array.from({ length: 36 }, (_, i) => page(i + 1).comments).flat(),
  });
  for (const n of [37, 38]) {
    fireEvent.click(screen.getByRole('button', { name: /Show the next/ }));
    const last = Math.min(n * 20, 753);
    await waitFor(() =>
      expect(
        document.getElementById(`cip-history-conversation:${last}`),
      ).toHaveTextContent(`Comment ${last}`),
    );
  }
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(container.querySelectorAll('article')).toHaveLength(753);
  expect(screen.queryByRole('button', { name: /Show the next/ })).toBeNull();
  expect(screen.getByText('All comments are shown.')).toBeInTheDocument();
  fetcher.mockRestore();
});
