import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, expect, test, vi } from 'vitest';
import fixture from '../../../cypress/fixtures/entity-profile.json';

const navigation = vi.hoisted(() => ({
  notFound: () => {
    throw new Error('NEXT_HTTP_ERROR_FALLBACK;404');
  },
  permanentRedirect: vi.fn((to: string) => {
    throw new Error(`NEXT_REDIRECT;${to}`);
  }),
}));
vi.mock('next/navigation', () => navigation);
const lookup = vi.hoisted(() => vi.fn());
vi.mock('@/services/requests/getEntityProfile', () => ({
  loadEntityProfile: lookup,
}));
vi.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string) => key,
}));
const ogHash = vi.hoisted(() =>
  vi.fn(async (): Promise<string | null> => null),
);
vi.mock('@/services/requests/ogImages', () => ({ getOgImageHash: ogHash }));
const claims = vi.hoisted(() => ({ enabled: false }));
vi.mock('@/lib/entityClaimFeature', () => ({
  entityClaimsEnabled: async () => claims.enabled,
}));
vi.mock('@/components/entities/EntityClaimClient', () => ({
  EntityClaimClient: () => null,
}));
vi.mock('@/components/entities/EntityDisputeClient', () => ({
  EntityDisputeClient: () => null,
}));
vi.mock('@/components/entities/EntityProfileClient', () => ({
  EntityProfileClient: () => null,
}));

vi.mock('../../app/[locale]/not-found', () => ({ SiteNotFound: () => null }));

/** A public tab renders its markup, then the profile client. */
const client = async <Props>(page: Promise<unknown>) =>
  ((await page) as { props: { children: [unknown, { props: Props }] } }).props
    .children[1].props;

const pages = import.meta.glob(
  '../../app/\[locale\]/cardano-treasury-funded-entities/**/page.tsx',
);
const profilePage = Object.keys(pages).find((path) =>
  path.endsWith('[slug]/page.tsx'),
)!;
beforeEach(() => {
  lookup.mockReset();
  ogHash.mockReset();
  ogHash.mockResolvedValue(null);
  claims.enabled = false;
});

test('the claim page is a 404 until enabled, then renders its read, moves a retired alias and is never indexed', async () => {
  expect(Object.keys(pages)).toHaveLength(8);
  const load = Object.entries(pages).find(([path]) =>
    path.endsWith('/claim/page.tsx'),
  )![1];
  const page = (await load()) as {
    default: (props: {
      params: Promise<object>;
    }) => Promise<{ key: string; props: { seed: unknown } }>;
    generateMetadata: (props: {
      params: Promise<object>;
    }) => Promise<{ robots: unknown }>;
  };
  const params = Promise.resolve({ locale: 'en', slug: 'kijani-labs' });
  lookup.mockResolvedValue({ status: 'found', value: fixture });
  await expect(page.default({ params })).rejects.toThrow(
    'NEXT_HTTP_ERROR_FALLBACK;404',
  );
  expect(lookup).not.toHaveBeenCalled();
  claims.enabled = true;
  const rendered = await page.default({ params });
  expect(rendered.key).toBe('kijani-labs');
  expect(rendered.props.seed).toEqual({ status: 'found', value: fixture });
  for (const status of ['found', 'failed', 'not-found'] as const) {
    lookup.mockResolvedValue({ status, value: fixture });
    expect((await page.generateMetadata({ params })).robots).toEqual({
      index: false,
      follow: true,
    });
  }
  lookup.mockResolvedValue({ status: 'moved', slug: 'kijani' });
  await expect(page.default({ params })).rejects.toThrow(
    'NEXT_REDIRECT;/en/cardano-treasury-funded-entities/kijani/claim',
  );
});

test('the profile page renders its read, moves a retired alias, and indexes only a found profile', async () => {
  const page = (await pages[profilePage]()) as {
    default: (props: { params: Promise<object> }) => Promise<unknown>;
    generateMetadata: (props: { params: Promise<object> }) => Promise<{
      title: unknown;
      robots: unknown;
    }>;
  };
  const params = Promise.resolve({ locale: 'de', slug: 'kijani-labs' });
  lookup.mockResolvedValue({ status: 'found', value: fixture });
  expect(await page.default({ params })).toBeTruthy();
  const fallback = {
    url: '/og/1694-default.png',
    width: 1200,
    height: 630,
    alt: '1694.io — Cardano governance, in the open',
  };
  const canonical =
    'https://www.1694.io/de/cardano-treasury-funded-entities/kijani-labs';
  expect(await page.generateMetadata({ params })).toEqual({
    title: { absolute: 'Kijani Labs · Cardano Entities · 1694.io' },
    description: undefined,
    alternates: { canonical },
    robots: { index: true, follow: true },
    openGraph: {
      title: 'Kijani Labs',
      description: undefined,
      url: canonical,
      type: 'profile',
      locale: 'de_DE',
      siteName: '1694.io',
      images: [fallback],
    },
    twitter: {
      card: 'summary_large_image',
      title: 'Kijani Labs',
      description: undefined,
      images: [fallback],
    },
  });
  expect(ogHash).toHaveBeenCalledWith('funded-entity', 'kijani-labs', 'de');
  lookup.mockResolvedValue({ status: 'moved', slug: 'kijani' });
  await expect(page.default({ params })).rejects.toThrow(
    'NEXT_REDIRECT;/de/cardano-treasury-funded-entities/kijani',
  );
  for (const status of ['not-found', 'failed'] as const) {
    lookup.mockResolvedValue({ status });
    expect(await page.default({ params })).toBeTruthy();
    expect((await page.generateMetadata({ params })).robots).toEqual({
      index: false,
      follow: true,
    });
  }
});

test('public tabs link the stored funded entity card; owner tabs and aliases keep the branded one (#798)', async () => {
  type Card = {
    openGraph?: { images?: unknown };
    twitter?: { images?: unknown };
  };
  const load = async (suffix: string) =>
    (await Object.entries(pages).find(([path]) =>
      path.endsWith(suffix),
    )![1]()) as {
      generateMetadata: (props: { params: Promise<object> }) => Promise<Card>;
    };
  const params = Promise.resolve({ locale: 'en', slug: 'kijani-labs' });
  lookup.mockResolvedValue({ status: 'found', value: fixture });
  ogHash.mockResolvedValue('0123456789abcdef');
  const card = {
    url: '/og/funded-entity/kijani-labs/0123456789abcdef.png',
    width: 1200,
    height: 630,
    alt: 'Kijani Labs',
  };
  for (const suffix of [
    '[slug]/page.tsx',
    '/body-of-work/page.tsx',
    '/record/page.tsx',
  ]) {
    const metadata = await (await load(suffix)).generateMetadata({ params });
    expect(metadata.openGraph?.images).toEqual([card]);
    expect(metadata.twitter?.images).toEqual([card]);
  }
  ogHash.mockClear();
  const wallets = await (
    await load('/wallets/page.tsx')
  ).generateMetadata({ params });
  expect(wallets.openGraph?.images).toEqual([
    expect.objectContaining({ url: '/og/1694-default.png' }),
  ]);
  expect(ogHash).not.toHaveBeenCalled();
  // A hash read under another spelling of the slug is not linked.
  const alias = await (
    await load('[slug]/page.tsx')
  ).generateMetadata({
    params: Promise.resolve({ locale: 'en', slug: 'kijani' }),
  });
  expect(alias.openGraph?.images).toEqual([
    expect.objectContaining({ url: '/og/1694-default.png' }),
  ]);
});

test.each(['record', 'body-of-work'])(
  '%s page keeps its canonical tab and alias redirect',
  async (tab) => {
    const load = Object.entries(pages).find(([path]) =>
      path.endsWith(`/${tab}/page.tsx`),
    )![1];
    const page = (await load()) as {
      default: (props: {
        params: Promise<object>;
      }) => Promise<{ props: { tab: string } }>;
      generateMetadata: (props: {
        params: Promise<object>;
      }) => Promise<{ alternates?: { canonical: string }; robots: unknown }>;
    };
    const params = Promise.resolve({ locale: 'ja', slug: 'kijani-labs' });
    lookup.mockResolvedValue({ status: 'found', value: fixture });
    expect((await client<{ tab: string }>(page.default({ params }))).tab).toBe(
      tab,
    );
    expect(
      (await page.generateMetadata({ params })).alternates?.canonical,
    ).toBe(
      `https://www.1694.io/ja/cardano-treasury-funded-entities/kijani-labs/${tab}`,
    );
    lookup.mockResolvedValue({ status: 'moved', slug: 'kijani' });
    await expect(page.default({ params })).rejects.toThrow(
      `NEXT_REDIRECT;/ja/cardano-treasury-funded-entities/kijani/${tab}`,
    );
    for (const status of ['failed', 'not-found']) {
      lookup.mockResolvedValue({ status });
      expect((await page.generateMetadata({ params })).robots).toEqual({
        index: false,
        follow: true,
      });
    }
  },
);

test('dispute page supplies the profile and a validated subject without reading a session, and is always noindex', async () => {
  const load = Object.entries(pages).find(([path]) =>
    path.endsWith('/dispute/page.tsx'),
  )![1];
  const page = (await load()) as {
    default: (props: {
      params: Promise<object>;
      searchParams: Promise<object>;
    }) => Promise<{
      key: string;
      props: { initialSubject?: string; seed: unknown };
    }>;
    generateMetadata: (props: {
      params: Promise<object>;
    }) => Promise<{ robots: unknown }>;
  };
  const params = Promise.resolve({ locale: 'de', slug: 'kijani-labs' });
  lookup.mockResolvedValue({ status: 'found', value: fixture });
  const rendered = await page.default({
    params,
    searchParams: Promise.resolve({}),
  });
  expect((rendered as unknown as { key: string }).key).toBe('kijani-labs');
  expect(
    (
      await page.default({
        params,
        searchParams: Promise.resolve({ subject: 'other' }),
      })
    ).props.initialSubject,
  ).toBe('other');
  expect(
    (
      await page.default({
        params,
        searchParams: Promise.resolve({ subject: 'unknown' }),
      })
    ).props.initialSubject,
  ).toBeUndefined();
  expect((await page.generateMetadata({ params })).robots).toEqual({
    index: false,
    follow: true,
  });
  lookup.mockResolvedValue({ status: 'moved', slug: 'kijani' });
  await expect(
    page.default({
      params,
      searchParams: Promise.resolve({ subject: 'other' }),
    }),
  ).rejects.toThrow(
    'NEXT_REDIRECT;/de/cardano-treasury-funded-entities/kijani/dispute?subject=other',
  );
});

test.each([
  { subject: 'other' },
  { subject: 'wrong_wallet' },
  { subject: 'unknown' },
  { subject: ['other', 'wrong_wallet'] },
])(
  'dispute status page restores only a validated subject: $subject',
  async ({ subject }) => {
    const { default: statusPage } =
      await import('../../app/[locale]/entity-route-status/page');
    const rendered = await statusPage({
      searchParams: Promise.resolve({
        entity: 'kijani-labs',
        status: '503',
        tab: 'dispute',
        subject,
      }),
    });
    expect(rendered.props.initialSubject).toBe(
      typeof subject === 'string' && subject !== 'unknown'
        ? subject
        : undefined,
    );
    expect(rendered.props.seed).toEqual({ status: 'failed' });
  },
);

test.each(['edit', 'wallets'])(
  '%s reads the profile with its guarded client, a titled noindex page',
  async (tab) => {
    const load = Object.entries(pages).find(([path]) =>
      path.endsWith(`/${tab}/page.tsx`),
    )![1];
    const page = (await load()) as {
      default: (props: {
        params: Promise<object>;
      }) => Promise<{ props: { tab: string; seed: unknown } }>;
      generateMetadata: (props: {
        params: Promise<object>;
      }) => Promise<{ title: unknown; robots: unknown }>;
    };
    const params = Promise.resolve({ locale: 'en', slug: 'kijani-labs' });
    lookup.mockResolvedValue({ status: 'found', value: fixture });
    expect(await client(page.default({ params }))).toMatchObject({
      tab,
      seed: { status: 'found' },
    });
    const label = tab === 'edit' ? 'Edit details' : 'Linked wallets';
    expect(await page.generateMetadata({ params })).toMatchObject({
      title: {
        absolute: `${label} · Kijani Labs · Cardano Entities · 1694.io`,
      },
      robots: { index: false, follow: true },
    });
    lookup.mockResolvedValue({ status: 'moved', slug: 'kijani' });
    await expect(page.default({ params })).rejects.toThrow(
      `NEXT_REDIRECT;/en/cardano-treasury-funded-entities/kijani/${tab}`,
    );
  },
);

// The clients are mocked away, so what is left is the schema.org markup.
async function markup(tab: string) {
  const load = Object.entries(pages).find(([path]) =>
    path.endsWith(`[slug]/${tab}page.tsx`),
  )![1];
  const page = (await load()) as {
    default: (props: object) => Promise<ReactNode>;
  };
  return renderToStaticMarkup(
    await page.default({
      params: Promise.resolve({ locale: 'de', slug: 'kijani-labs' }),
      searchParams: Promise.resolve({}),
    }),
  );
}

test('the profile tab names its entity, once for every language', async () => {
  lookup.mockResolvedValue({ status: 'found', value: fixture });
  const script = /^<script type="application\/ld\+json">(.*)<\/script>$/.exec(
    await markup(''),
  );
  const [page, , entity] = JSON.parse(script![1])['@graph'];
  const id =
    'https://www.1694.io/cardano-treasury-funded-entities/kijani-labs#entity';
  expect(page.mainEntity).toEqual({ '@id': id });
  expect(entity).toEqual({
    '@type': 'Organization',
    '@id': id,
    name: 'Kijani Labs',
    url: 'https://kijanilabs.example',
  });
});

test.each(['record/', 'body-of-work/'])(
  '%s describes the page, not the entity',
  async (tab) => {
    lookup.mockResolvedValue({ status: 'found', value: fixture });
    const html = await markup(tab);
    expect(html).toContain('"BreadcrumbList"');
    expect(html).not.toContain('mainEntity');
    expect(html).not.toContain('"Organization"');
  },
);

test.each(['edit/', 'wallets/', 'claim/', 'dispute/'])(
  '%s publishes no markup',
  async (tab) => {
    claims.enabled = true;
    lookup.mockResolvedValue({ status: 'found', value: fixture });
    expect(await markup(tab)).toBe('');
  },
);
