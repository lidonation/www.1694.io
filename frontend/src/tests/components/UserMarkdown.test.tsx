import { render as renderReact, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactElement } from 'react';
import { expect, test } from 'vitest';
import UserMarkdown from '@/components/atoms/UserMarkdown';
import { userMarkdownPlainText } from '@/lib/userMarkdown';
import {
  uploadPath,
  UPLOAD_DEFAULT_API_ORIGIN,
} from '../../../../backend/src/attachment/upload-contract';

function render(tree: ReactElement) {
  return renderReact(
    <NextIntlClientProvider
      locale="en"
      timeZone="UTC"
      messages={{
        ui: { opensInNewTab: 'opens in a new tab', markdownTable: 'Table' },
      }}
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
  ['#### A\n\n# B\n\n> ## Quoted heading', [6, 4, 5]],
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

test('renders code and quoted code in bounded scrollable blocks without interpreting HTML', () => {
  const source =
    'Inline `<b>safe</b>`\n\n```html\n<script>unsafe()</script>\n```\n\n> ```\n> quoted code\n> ```';
  const { container } = render(<UserMarkdown source={source} />);
  const blocks = container.querySelectorAll('pre');
  expect(blocks).toHaveLength(2);
  expect(blocks[0]).toHaveClass('max-h-64', 'overflow-auto');
  expect(blocks[0]).toHaveAttribute('tabindex', '0');
  expect(blocks[0].querySelector('code')).toHaveTextContent(
    '<script>unsafe()</script>',
  );
  expect(container.querySelector('blockquote pre code')).toHaveTextContent(
    'quoted code',
  );
  expect(container.querySelector('p code')).toHaveTextContent('<b>safe</b>');
  expect(container.querySelector('script, b')).toBeNull();
  expect(userMarkdownPlainText(source)).toBe(
    'Inline <b>safe</b> <script>unsafe()</script> quoted code',
  );
});

test('renders safe Markdown tables with formatting and scrollable semantics', () => {
  const source =
    '| Proposal | Budget |\n| :--- | ---: |\n| [Reference](https://example.test) | **₳2,317,500** |\n| [unsafe](javascript:alert(1)) | <script>bad</script> |';
  const { container } = render(<UserMarkdown source={source} />);
  const table = screen.getByRole('table');
  expect(screen.getByRole('region', { name: 'Table' })).toHaveAttribute(
    'tabindex',
    '0',
  );
  expect(
    within(table).getByRole('columnheader', { name: 'Proposal' }),
  ).toBeInTheDocument();
  expect(
    within(table).getByRole('link', { name: /Reference/ }),
  ).toHaveAttribute('href', 'https://example.test/');
  expect(within(table).getByText('₳2,317,500').tagName).toBe('STRONG');
  expect(container.querySelector('script')).toBeNull();
  expect(within(table).getAllByRole('link')).toHaveLength(1);
  expect(userMarkdownPlainText(source)).toContain(
    'Proposal Budget Reference ₳2,317,500',
  );
});

test('keeps duration and cost columns together only in matching budget tables', () => {
  const { rerender } = render(
    <UserMarkdown
      source={
        '| Milestone | Deliverable | Duration | Cost |\n| --- | --- | --- | --- |\n| Work | Details | Q1 2027 12 weeks | ₳514,445 |'
      }
    />,
  );
  expect(screen.getByRole('table')).toHaveClass(
    '[&_td:nth-last-child(-n+2)]:whitespace-nowrap',
    '[&_th:nth-last-child(-n+2)]:whitespace-nowrap',
  );
  rerender(
    <NextIntlClientProvider
      locale="en"
      timeZone="UTC"
      messages={{ ui: { markdownTable: 'Table' } }}
    >
      <UserMarkdown
        source={
          '| Duration | Description |\n| --- | --- |\n| 12 weeks | Long text |'
        }
      />
    </NextIntlClientProvider>,
  );
  expect(screen.getByRole('table')).not.toHaveClass(
    '[&_td:nth-last-child(-n+2)]:whitespace-nowrap',
  );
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

test('each text displays only its own guarded image receipts, never name-based aliases', () => {
  const publicId = '2eb039fd-bef9-4ca4-8229-34fb621ce3d2';
  const otherId = 'dfa410db-baff-48a3-801f-47a399bdcfcd';
  const first = {
    id: 1,
    publicId,
    url: uploadPath(publicId),
    mediaType: 'image/png' as const,
    name: 'chart.png',
    sizeBytes: 32,
  };
  const second = {
    ...first,
    id: 2,
    publicId: otherId,
    url: uploadPath(otherId),
  };
  const href = (path: string) => new URL(path, UPLOAD_DEFAULT_API_ORIGIN).href;
  const remote = `https://example.test${first.url}`;
  const insecure = href(first.url).replace('https:', 'http:');
  const source = `![a](${first.url})\n\n![b](${href(second.url)})\n\n![legacy](${href('/attachments/chart.png')})\n\n![remote](${remote})\n\n![insecure](${insecure})\n\n![query](${href(first.url)}?anything=1)`;
  const { container } = render(
    <>
      <UserMarkdown source={source} uploads={[first]} />
      <UserMarkdown source={source} uploads={[second]} />
    </>,
  );
  const [one, two] = container.querySelectorAll<HTMLElement>(
    '[data-user-content]',
  );
  const a = within(one).getByRole('img', { name: 'a' });
  expect(a).toHaveAttribute('src', href(first.url));
  expect(a.getAttributeNames().sort()).toEqual(['alt', 'crossorigin', 'src']);
  expect(within(one).getAllByRole('img')).toHaveLength(1);
  expect(within(two).getByRole('img', { name: 'b' })).toHaveAttribute(
    'src',
    href(second.url),
  );
  expect(within(two).getAllByRole('img')).toHaveLength(1);
  expect(one).toHaveTextContent(`![b](${href(second.url)})`);
  expect(one).toHaveTextContent(`![legacy](${href('/attachments/chart.png')})`);
  expect(two).toHaveTextContent(`![a](${first.url})`);
  expect(userMarkdownPlainText(`![a](${first.url})`, [first])).toBe('a');
});

test('resolves a verified legacy alias to the same guarded file', () => {
  const publicId = '2eb039fd-bef9-4ca4-8229-34fb621ce3d2';
  const url = uploadPath(publicId);
  const renderUpload = {
    id: 1,
    publicId,
    url,
    mediaType: 'image/png' as const,
    name: 'chart copy.png',
    sizeBytes: 32,
    legacyUrl: '/attachments/chart%20copy.png',
  };
  render(
    <UserMarkdown
      source={`![old](${renderUpload.legacyUrl})`}
      uploads={[renderUpload]}
    />,
  );
  expect(screen.getByRole('img', { name: 'old' })).toHaveAttribute(
    'src',
    new URL(url, UPLOAD_DEFAULT_API_ORIGIN).href,
  );
});

test('trusts a legacy alias by its own shape, not by the display name, and rejects malformed aliases', () => {
  const publicId = '2eb039fd-bef9-4ca4-8229-34fb621ce3d2';
  const url = uploadPath(publicId);
  const upload = {
    id: 1,
    publicId,
    url,
    mediaType: 'image/png' as const,
    name: 'Quarterly chart.png',
    sizeBytes: 32,
  };
  const { container } = render(
    <>
      <UserMarkdown
        source="![stored](/attachments/1700000000-chart.png)"
        uploads={[
          { ...upload, legacyUrl: '/attachments/1700000000-chart.png' },
        ]}
      />
      <UserMarkdown
        source="![nested](/attachments/a/b.png)"
        uploads={[{ ...upload, legacyUrl: '/attachments/a/b.png' }]}
      />
      <UserMarkdown
        source="![remote](https://example.test/attachments/c.png)"
        uploads={[
          { ...upload, legacyUrl: 'https://example.test/attachments/c.png' },
        ]}
      />
    </>,
  );
  const [stored, nested, remote] = container.querySelectorAll<HTMLElement>(
    '[data-user-content]',
  );
  expect(within(stored).getByRole('img', { name: 'stored' })).toHaveAttribute(
    'src',
    new URL(url, UPLOAD_DEFAULT_API_ORIGIN).href,
  );
  expect(within(nested).queryByRole('img')).not.toBeInTheDocument();
  expect(within(remote).queryByRole('img')).not.toBeInTheDocument();
});

test('marks HTTPS links as new-tab navigation and keeps other destinations literal', () => {
  const denied = [
    '[insecure](http://example.test)',
    'http://example.test/plain',
    '[relative](/internal)',
    '[data](data:text/plain,example)',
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
  expect(links[0]).toHaveAccessibleDescription('https://example.test/source');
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

test('approved upload images explicitly use credentials across the API origin', () => {
  const publicId = 'c7ecb0d1-1b14-4fc2-b1c0-411f0deafdb1';
  render(
    <UserMarkdown
      source={`![Private chart](${uploadPath(publicId)})`}
      uploads={[
        {
          id: 1,
          publicId,
          url: uploadPath(publicId),
          name: 'chart.png',
          mediaType: 'image/png',
          sizeBytes: 12,
        },
      ]}
    />,
  );
  expect(screen.getByRole('img', { name: 'Private chart' })).toHaveAttribute(
    'crossorigin',
    'use-credentials',
  );
});

test.each(['a\\@b.com', 'www\\.a.com', 'http\\://a.com', 'a@b.com'])(
  'shows the address %s that readers cannot open as words',
  (address) => {
    const words = address.replace('\\', '');
    const { container } = render(
      <UserMarkdown source={`See ${address} now`} />,
    );
    expect(region(container)).toHaveTextContent(`See ${words} now`);
    expect(region(container).querySelector('a')).toBeNull();
    expect(userMarkdownPlainText(`See ${address} now`)).toBe(
      `See ${words} now`,
    );
  },
);
