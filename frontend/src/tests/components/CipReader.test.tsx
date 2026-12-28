import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { readFileSync } from 'node:fs';
import messages from '../../../messages/en.json';
import { parseCip, getHeadings } from '@/lib/cip1694/markdown';
import CipReader from '@/components/1694.io/CipReader';
import { createAgent } from '@ui-sdk/react/agent';
import { CipMarkdown } from '@/components/learn/CipMarkdown';

const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }));

vi.mock('@/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/navigation')>()),
  useRouter: () => ({ refresh }),
}));

const fixture = readFileSync('src/tests/fixtures/cip1694.md', 'utf8');
const doc = {
  ...parseCip(fixture),
  commit: 'a'.repeat(40),
  changedAt: '2026-11-01T12:00:00Z',
  fetchedAt: '2026-11-26T17:00:00Z',
};

describe('CIP reader', () => {
  it('preserves every source heading with stable unique ids and only one page h1', () => {
    const { container } = render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <CipReader state={{ kind: 'ready', document: doc, stale: false }} />
      </NextIntlClientProvider>,
    );
    const headings = getHeadings(doc.markdown);
    expect(
      headings.filter((h) => h.depth === 2 || h.depth === 3).length,
    ).toBeGreaterThanOrEqual(33);
    for (const heading of headings)
      expect(container.querySelector(`[id="${heading.id}"]`)).toHaveTextContent(
        heading.text,
      );
    expect(container.querySelectorAll('h1')).toHaveLength(1);
    const toc = screen.getByRole('navigation', { name: 'Contents' });
    expect(toc.querySelectorAll('a')).toHaveLength(
      headings.filter(
        (h) =>
          h.depth === 2 ||
          (h.depth === 3 &&
            doc.markdown.indexOf('### ' + h.text) >
              doc.markdown.indexOf('## Specification') &&
            doc.markdown.indexOf('### ' + h.text) <
              doc.markdown.indexOf('## Rationale')),
      ).length,
    );
    expect(container.querySelector('table')).not.toBeNull();
  });
  it('renders GFM, nested lists, images, footnotes, duplicate headings and safe relative links', () => {
    const markdown =
      '## Same\n\n## Same\n\n- Outer\n  - Inner\n\n![Diagram](diagram.png)\n\n[Other](../CIP-0001/README.md)\n\nNote[^1]\n\n[^1]: Footnote\n\n| Key | Value |\n| --- | --- |\n| One | Two |\n\n```text\nlong code line\n```\n\n<details>\n<summary>Workshop</summary>\n\nWorkshop text.\n\n</details>\n<script>alert(1)</script>\n';
    const { container } = render(
      <CipMarkdown markdown={markdown} commit={doc.commit} />,
    );
    expect(container.querySelector('#same-1')).toBeInTheDocument();
    expect(container.querySelector('ul ul')).toBeInTheDocument();
    expect(screen.getByAltText('Diagram').getAttribute('src')).toContain(
      '/' + doc.commit + '/CIP-1694/diagram.png',
    );
    expect(screen.getByRole('link', { name: 'Other' })).toHaveAttribute(
      'href',
      expect.stringContaining('/CIP-0001/README.md'),
    );
    expect(container.querySelector('pre code')).toHaveTextContent(
      'long code line',
    );
    expect(container.querySelector('summary')).toHaveTextContent('Workshop');
    expect(container.querySelector('script')).toBeNull();
    const footnote = container.querySelector('a[data-footnote-ref]');
    expect(footnote).not.toBeNull();
    expect(
      container.querySelector(footnote!.getAttribute('href')!),
    ).toBeInTheDocument();
    expect(container.querySelector('[data-footnotes]')).toHaveTextContent(
      'Footnote',
    );
    expect(container.querySelector('table')).toHaveTextContent('Two');
    expect(
      screen.getByRole('columnheader', { name: 'Key' }),
    ).toBeInTheDocument();
    expect(container.querySelector('dt')).toHaveTextContent('Key');
  });
  it('derives contents text and ids from the same parse as the rendered headings', () => {
    const markdown =
      '## A &amp; B\n\n## Use `a<b` &copy;\n\n## Link [x](y) and *em*\n';
    const { container } = render(
      <CipMarkdown markdown={markdown} commit={doc.commit} />,
    );
    const headings = getHeadings(markdown);
    expect(headings.map((h) => h.text)).toEqual([
      'A & B',
      'Use a<b ©',
      'Link x and em',
    ]);
    expect([...container.querySelectorAll('h2')].map((h) => h.id)).toEqual(
      headings.map((h) => h.id),
    );
  });
  it('parses a document once for all requests, and again when it changes', () => {
    const tree = (markdown: string, commit: string) =>
      CipMarkdown({ markdown, commit }).props.children;
    const first = tree('## One\n\n[File](a.md)', 'a'.repeat(40));
    expect(tree('## One\n\n[File](a.md)', 'a'.repeat(40))).toBe(first);
    const { container } = render(
      <CipMarkdown
        markdown={'## Two\n\n[File](a.md)'}
        commit={'b'.repeat(40)}
      />,
    );
    expect(container.querySelector('h2')).toHaveTextContent('Two');
    expect(container.querySelector('a')?.href).toContain('b'.repeat(40));
    expect(getHeadings('## Two')).toBe(getHeadings('## Two'));
    expect(getHeadings('## Three')[0].text).toBe('Three');
  });
  it('provides an operable retry and no source card on error or loading', async () => {
    const agent = createAgent();
    const view = render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <CipReader state={{ kind: 'error' }} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      'We could not load CIP-1694',
    );
    expect(view.container.querySelector('[data-cip-source]')).toBeNull();
    const retry = screen.getByRole('button', { name: 'Try again' });
    fireEvent.click(retry);
    expect(refresh).toHaveBeenCalledOnce();
    expect(agent.snapshot().some((entry) => entry.label === 'Try again')).toBe(
      true,
    );
    view.rerender(
      <NextIntlClientProvider locale="en" messages={messages}>
        <CipReader state={{ kind: 'loading' }} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole('status')).toHaveTextContent('Loading CIP-1694');
    expect(view.container.querySelector('[data-cip-source]')).toBeNull();
    expect(
      view.container.querySelector('.cip-contents [data-skeleton]'),
    ).toBeInTheDocument();
  });
  it('shows cached fetch time without hiding the document', () => {
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <CipReader state={{ kind: 'ready', document: doc, stale: true }} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole('status')).toHaveTextContent(/saved copy/i);
    expect(screen.getByText('2026-11-26 17:00 UTC')).toBeInTheDocument();
  });
});

it('includes the history anchor even when the document source is unavailable', () => {
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <CipReader
        state={{ kind: 'error' }}
        history={
          <section>
            <h2 id="history-of-the-conversation">History</h2>
          </section>
        }
      />
    </NextIntlClientProvider>,
  );
  expect(
    screen.getByRole('link', { name: 'History of the conversation' }),
  ).toHaveAttribute('href', '#history-of-the-conversation');
});
