import { describe, expect, it } from 'vitest';
import {
  responseViolations,
  localNavigationPaths,
  type ResponseExpectation,
} from '../../../cypress/support/publicSeoResponse';

const origin = 'https://www.1694.io';
const expectation: ResponseExpectation = {
  status: 200,
  canonical: `${origin}/en`,
  indexable: true,
  description: true,
  content: ['Published & public'],
  languages: [
    ['en', `${origin}/en`],
    ['de', `${origin}/de`],
  ],
};
const html = `<html><head><title>Home | 1694.io</title>
<meta name="description" content="Public governance information">
<link rel="canonical" href="${origin}/en">
<link rel="alternate" hreflang="en" href="${origin}/en">
<link rel="alternate" hreflang="de" href="${origin}/de"></head>
<body><main>Published &amp; public</main></body></html>`;
const headers = {
  link: `<${origin}/de>; rel="alternate"; hreflang="de", <${origin}/en>; rel="alternate"; hreflang="en"`,
};
function check(
  source = html,
  status = 200,
  responseHeaders: Record<string, unknown> = headers,
  want = expectation,
) {
  return responseViolations(
    new DOMParser().parseFromString(source, 'text/html'),
    status,
    responseHeaders,
    want,
  );
}

describe('public HTTP response regression oracle', () => {
  it('accepts decoded visible content and order-independent raw alternates', () => {
    expect(check()).toEqual([]);
  });
  it.each([
    [
      'missing canonical',
      html.replace(/<link rel="canonical"[^>]+>/, ''),
      /canonical/,
    ],
    [
      'wrong query canonical',
      html.replace(
        'rel="canonical" href="https://www.1694.io/en"',
        'rel="canonical" href="https://www.1694.io/en?utm_source=x"',
      ),
      /canonical/,
    ],
    [
      'script-only content',
      html.replace(
        'Published &amp; public',
        '<script>Published &amp; public</script>',
      ),
      /content/,
    ],
    [
      'style-only content',
      html.replace(
        'Published &amp; public',
        '<style>Published &amp; public</style>',
      ),
      /content/,
    ],
    [
      'production blanket noindex',
      html.replace(
        '</head>',
        '<meta name="robots" content="noindex, follow"></head>',
      ),
      /noindex/,
    ],
  ])('rejects %s', (_name, source, message) => {
    expect(check(source).join('\n')).toMatch(message);
  });
  it('rejects a dead localized destination response', () => {
    expect(check(html, 404).join()).toMatch(/status: expected 200, got 404/);
  });
  it('rejects bare unknown-path 200 instead of 404', () => {
    expect(
      check(html, 200, headers, { ...expectation, status: 404 }).join(),
    ).toMatch(/status/);
  });
  it('rejects missing and inconsistent raw HTTP alternates', () => {
    expect(check(html, 200, { link: '' }).join()).toMatch(/HTTP alternates/);
    expect(
      check(html, 200, {
        link: `<${origin}/ja>; rel="alternate"; hreflang="ja"`,
      }).join(),
    ).toMatch(/HTTP alternates/);
  });
  it('keeps Preview header exclusion independent from indexable page metadata', () => {
    expect(
      check(
        html,
        200,
        { ...headers, 'x-robots-tag': 'noindex' },
        { ...expectation, environment: 'preview' },
      ),
    ).toEqual([]);
    expect(
      check(html, 200, headers, {
        ...expectation,
        environment: 'preview',
      }).join(),
    ).toMatch(/Preview/);
    expect(
      check(html, 200, { ...headers, 'x-robots-tag': 'none' }).join(),
    ).toMatch(/noindex/);
  });
  it('treats only noindex/none robots directives as exclusions', () => {
    const preview = html.replace(
      '</head>',
      '<meta name="robots" content="index, follow, max-image-preview:none"></head>',
    );
    expect(check(preview)).toEqual([]);
    expect(
      check(html, 200, {
        ...headers,
        'x-robots-tag': 'max-image-preview:none',
      }),
    ).toEqual([]);
    expect(
      check(html, 200, {
        ...headers,
        'x-robots-tag': 'googlebot: noindex',
      }).join(),
    ).toMatch(/noindex/);
  });
  it('requires an exclusion on non-indexable pages', () => {
    expect(
      check(html, 200, headers, { ...expectation, indexable: false }).join(),
    ).toMatch(/exclusion/);
  });
});

describe('global href regression oracle', () => {
  it('collects unique same-origin locale paths and leaves external destinations alone', () => {
    const doc = new DOMParser().parseFromString(
      '<header><a href="/de/dreps">DReps</a><a href="https://outside.invalid">External</a></header><footer><a href="/de/dreps">DReps</a></footer>',
      'text/html',
    );
    expect(localNavigationPaths(doc, 'https://local.test/de', 'de')).toEqual([
      '/de/dreps',
    ]);
  });
  it.each(['/dead-global-href', '/en/dreps', '#', 'javascript:void(0)'])(
    'rejects unlocalized or non-navigable href %s',
    (href) => {
      const doc = new DOMParser().parseFromString(
        `<header><a href="${href}">Broken</a></header>`,
        'text/html',
      );
      expect(() =>
        localNavigationPaths(doc, 'https://local.test/de', 'de'),
      ).toThrow(/href/);
    },
  );
});
