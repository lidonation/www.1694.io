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
vi.mock('@/components/entities/EntityDisputeClient', () => ({
  EntityDisputeClient: () => null,
}));
vi.mock('@/components/entities/EntityProfileClient', () => ({
  EntityProfileClient: () => null,
}));

vi.mock('../../app/[locale]/not-found', () => ({ SiteNotFound: () => null }));

const pages = import.meta.glob(
  '../../app/\[locale\]/cardano-treasury-funded-entities/**/page.tsx',
);
const profilePage = Object.keys(pages).find((path) =>
  path.endsWith('[slug]/page.tsx'),
)!;
beforeEach(() => lookup.mockReset());

test('the claim page still to build is a real not-found page, not an empty frame', async () => {
  expect(Object.keys(pages)).toHaveLength(7);
  for (const [path, load] of Object.entries(pages)) {
    if (
      path === profilePage ||
      path.endsWith('/record/page.tsx') ||
      path.endsWith('/dispute/page.tsx') ||
      path.endsWith('/edit/page.tsx') ||
      path.endsWith('/wallets/page.tsx') ||
      !path.includes('[slug]')
    )
      continue;
    const page = (await load()) as {
      default: () => never;
      metadata?: { robots: { index: boolean; follow: boolean } };
    };
    expect(() => page.default(), path).toThrow('NEXT_HTTP_ERROR_FALLBACK;404');
    if (/\/(edit|wallets|claim|dispute)\//.test(path))
      expect(page.metadata?.robots, path).toEqual({
        index: false,
        follow: true,
      });
  }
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
  expect(await page.generateMetadata({ params })).toEqual({
    title: { absolute: 'Kijani Labs · Cardano Entities · 1694.io' },
    description: undefined,
    alternates: {
      canonical:
        'https://www.1694.io/de/cardano-treasury-funded-entities/kijani-labs',
    },
    robots: { index: true, follow: true },
  });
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

test('record page keeps its canonical tab and alias redirect', async () => {
  const load = Object.entries(pages).find(([path]) =>
    path.endsWith('/record/page.tsx'),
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
  expect((await page.default({ params })).props.tab).toBe('record');
  expect((await page.generateMetadata({ params })).alternates?.canonical).toBe(
    'https://www.1694.io/ja/cardano-treasury-funded-entities/kijani-labs/record',
  );
  lookup.mockResolvedValue({ status: 'moved', slug: 'kijani' });
  await expect(page.default({ params })).rejects.toThrow(
    'NEXT_REDIRECT;/ja/cardano-treasury-funded-entities/kijani/record',
  );
  for (const status of ['failed', 'not-found']) {
    lookup.mockResolvedValue({ status });
    expect((await page.generateMetadata({ params })).robots).toEqual({
      index: false,
      follow: true,
    });
  }
});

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
    expect((await page.default({ params })).props).toMatchObject({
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
