export type ResponseExpectation = {
  status: number;
  canonical?: string;
  indexable: boolean;
  description?: boolean;
  content?: string[];
  languages?: string[][];
  environment?: 'preview' | 'production';
};

const sorted = (pairs: string[][]) =>
  pairs.map((pair) => pair.join(' ')).sort();
// Directives are comma-separated, optionally prefixed by a bot name
// (`googlebot: noindex`). Valued directives such as `max-image-preview:none`
// are not exclusions.
const valued =
  /^(max-image-preview|max-snippet|max-video-preview|unavailable_after)$/i;
const excludes = (value: string) =>
  value.split(',').some((part) => {
    const [name, ...rest] = part.split(':');
    if (rest.length && valued.test(name.trim())) return false;
    return /^(noindex|none)$/i.test(
      (rest.length ? rest.join(':') : name).trim(),
    );
  });

// Parse inert HTTP HTML, never evaluate scripts or count serialized Flight data.
// Next's streamed server segments can live outside main until hydration moves them.
export function sourceText(document: Document): string {
  const body = document.body.cloneNode(true) as HTMLElement;
  body
    .querySelectorAll('script, style, template, noscript')
    .forEach((node) => node.remove());
  return (body.textContent ?? '').replace(/\s+/g, ' ').trim();
}

export function responseViolations(
  document: Document,
  status: number,
  headers: Record<string, unknown>,
  expected: ResponseExpectation,
): string[] {
  const errors: string[] = [];
  const verify = (condition: boolean, message: string) => {
    if (!condition) errors.push(message);
  };
  verify(
    status === expected.status,
    `status: expected ${expected.status}, got ${status}`,
  );
  const titles = [...document.querySelectorAll('title')].filter(
    (node) => !node.closest('svg'),
  );
  verify(
    titles.length === 1 && !!titles[0].textContent?.trim(),
    'title: expected one nonempty document title',
  );
  if (expected.description) {
    const descriptions = [
      ...document.querySelectorAll('meta[name="description"]'),
    ];
    verify(
      descriptions.length === 1 &&
        (descriptions[0].getAttribute('content')?.trim().length ?? 0) > 20,
      'description: expected one substantive description',
    );
  }
  const canonical = [...document.querySelectorAll('link[rel="canonical"]')].map(
    (node) => node.getAttribute('href'),
  );
  verify(
    JSON.stringify(canonical) ===
      JSON.stringify(expected.canonical ? [expected.canonical] : []),
    `canonical: expected ${expected.canonical ?? 'none'}, got ${canonical.join(', ')}`,
  );
  const htmlLanguages = [
    ...document.querySelectorAll('link[rel="alternate"][hreflang]'),
  ].map((node) => [
    node.getAttribute('hreflang') ?? '',
    node.getAttribute('href') ?? '',
  ]);
  const rawLink = String(headers.link ?? '');
  const httpLanguages = rawLink.split(',').flatMap((entry) => {
    const href = entry.match(/<([^>]+)>/)?.[1];
    const language = entry.match(/hreflang="([^";]+)"/i)?.[1];
    return href && language && /rel="alternate"/i.test(entry)
      ? [[language, href]]
      : [];
  });
  const languages = sorted(expected.languages ?? []);
  verify(
    JSON.stringify(sorted(htmlLanguages)) === JSON.stringify(languages),
    'HTML alternates: unexpected locale inventory or URLs',
  );
  verify(
    JSON.stringify(sorted(httpLanguages)) === JSON.stringify(languages),
    'HTTP alternates: unexpected locale inventory or URLs',
  );
  const metaExclusion = [
    ...document.querySelectorAll('meta[name="robots"], meta[name="googlebot"]'),
  ].some((node) => excludes(node.getAttribute('content') ?? ''));
  const headerExclusion = excludes(String(headers['x-robots-tag'] ?? ''));
  if (expected.environment === 'preview')
    verify(headerExclusion, 'Preview: missing environment noindex header');
  else if (expected.indexable)
    verify(
      !headerExclusion,
      'noindex: indexable production response excluded by header',
    );
  if (expected.indexable)
    verify(!metaExclusion, 'noindex: indexable page excluded by metadata');
  else
    verify(
      metaExclusion || headerExclusion,
      'exclusion: non-indexable page needs noindex',
    );
  const text = sourceText(document);
  for (const content of expected.content ?? [])
    verify(
      text.includes(content),
      `content: absent from script-stripped source: ${content}`,
    );
  return errors;
}

export function localNavigationPaths(
  document: Document,
  address: string,
  locale: string,
): string[] {
  const origin = new URL(address).origin;
  const paths = new Set<string>();
  for (const anchor of document.querySelectorAll(
    'header a[href], footer a[href]',
  )) {
    const href = anchor.getAttribute('href') ?? '';
    if (!href || href.startsWith('#'))
      throw new Error(`global href is not navigable: ${href}`);
    const url = new URL(href, address);
    if (!['http:', 'https:'].includes(url.protocol))
      throw new Error(`unsupported global href: ${href}`);
    if (url.origin !== origin) continue;
    if (
      url.pathname !== `/${locale}` &&
      !url.pathname.startsWith(`/${locale}/`)
    )
      throw new Error(`global href lacks current locale: ${href}`);
    paths.add(url.pathname + url.search);
  }
  if (!paths.size) throw new Error('no local global href destinations found');
  return [...paths].sort();
}
