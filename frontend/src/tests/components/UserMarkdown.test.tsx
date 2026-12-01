import { render as renderReact, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactElement } from 'react';
import { expect, test } from 'vitest';
import UserMarkdown from '@/components/atoms/UserMarkdown';
import { userMarkdownPlainText } from '@/lib/userMarkdown';

function render(tree: ReactElement) {
  return renderReact(
    <NextIntlClientProvider
      locale="en"
      timeZone="UTC"
      messages={{ ui: { opensInNewTab: 'opens in a new tab' } }}
    >
      {tree}
    </NextIntlClientProvider>,
  );
}

const region = (container: HTMLElement) =>
  container.querySelector<HTMLElement>('[data-user-content]')!;

test('renders prose and preserves three levels of mixed list nesting', () => {
  const { container } = render(
    <UserMarkdown
      source={'**For**\n*review*\n\n1. First\n   - Nested\n     1. Deep'}
    />,
  );
  const body = region(container);
  expect(body.querySelector('p')?.innerHTML).toMatch(
    /<strong>For<\/strong><br\s*\/?>\s*<em>review<\/em>/,
  );
  expect(body.querySelector('ol > li > ul > li > ol > li')).toHaveTextContent(
    'Deep',
  );
});

test.each([
  ['# A\n## B\n### C\n#### D\n##### E\n###### F', [4, 5, 6, 6, 6, 6]],
  ['### A', [4]],
  ['## A\n### B', [4, 5]],
  ['# A\n#### B', [4, 5]],
  ['A\n===\n\nB\n---', [4, 5]],
  ['#### A\n\n# B\n\n> ## Not a heading', [5, 4]],
] as const)(
  'ranks only the actual heading levels used in %s',
  (source, ranks) => {
    render(<UserMarkdown source={source} />);
    expect(
      screen.getAllByRole('heading').map((node) => Number(node.tagName[1])),
    ).toEqual(ranks);
  },
);

test('shows unsupported syntax literally without turning HTML into DOM', () => {
  const chunks = [
    '<b class="reader" id="reader" style="color:red">raw</b>',
    '<iframe title="example"></iframe>',
    '<script>example()</script>',
    '<img alt="raw image">',
    '<svg><title>icon</title></svg>',
    '<!-- retained comment -->',
    '> **quoted text**',
    '`<b>inline code</b>`',
    '```html\n<p>code block</p>\n```',
    '| A | B |\n| - | - |\n| 1 | 2 |',
    '---',
    '~~struck text~~',
  ];
  const { container } = render(<UserMarkdown source={chunks.join('\n\n')} />);
  const body = region(container);
  for (const chunk of chunks) expect(body.textContent).toContain(chunk);
  expect(
    Array.from(body.querySelectorAll('*')).every(
      (node) =>
        ['P', 'BR'].includes(node.tagName) && node.attributes.length === 0,
    ),
  ).toBe(true);
});

test('leaves image syntax literal without a guarded per-text upload contract', () => {
  const chunks = [
    '![remote](https://images.example.test/chart.png)',
    '![legacy](https://1694.io/attachments/chart.png)',
    '![alias](/attachments/chart.png)',
    '![reference][chart]',
    '[chart]: https://images.example.test/chart.png',
  ];
  const { container } = render(<UserMarkdown source={chunks.join('\n\n')} />);
  expect(region(container).querySelector('img, a')).toBeNull();
  for (const chunk of chunks)
    expect(region(container).textContent).toContain(chunk);
});

test('marks HTTPS links as new-tab navigation and keeps other destinations literal', () => {
  const denied = [
    '[insecure](http://example.test)',
    'http://example.test/plain',
    '[relative](/internal)',
    '[other](mailto:note@example.test)',
  ];
  const { container } = render(
    <UserMarkdown
      source={[
        '[**Reference**](https://example.test/source "Custom title")',
        'https://www.youtube.com/watch?v=example',
        'https://example.test/report.pdf',
        ...denied,
      ].join('\n\n')}
    />,
  );
  const body = region(container);
  const links = within(body).getAllByRole('link');
  expect(links).toHaveLength(3);
  expect(links[0]).toHaveAccessibleName('Reference opens in a new tab');
  expect(links[0]).toHaveAttribute('href', 'https://example.test/source');
  expect(links[0]).not.toHaveAttribute('title');
  for (const link of links) {
    expect(link).toHaveAccessibleName(/opens in a new tab$/);
    expect(link).toHaveTextContent('↗');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer nofollow ugc');
  }
  for (const chunk of denied) expect(body.textContent).toContain(chunk);
  expect(body.querySelector('iframe, video, object')).toBeNull();
});

test('keeps an unsupported task marker without creating a checkbox', () => {
  render(<UserMarkdown source={'- [X] **Publish**'} />);
  expect(screen.getByRole('listitem')).toHaveTextContent('[X] Publish');
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
});

test('plain text removes supported formatting but retains literal source', () => {
  expect(userMarkdownPlainText('**voted no.**')).toBe('voted no.');
  expect(
    userMarkdownPlainText(
      '## Decision\n\n1. *No*\n2. [Read](https://example.test)\n\n<b>raw</b>',
    ),
  ).toBe('Decision No Read <b>raw</b>');
});
