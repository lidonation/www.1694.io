import { render, screen } from '@testing-library/react';
import { createTranslator, NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { notesPage } from '../fixtures/profileNotes';
import { SERVER_NOTES_PAGES } from '@/services/requests/getProfileNotes';
import { beforeEach, expect, test, vi } from 'vitest';
import ProfileNotesPage, {
  generateMetadata as notesMetadata,
} from '@/app/[locale]/dreps/[drepid]/(profile)/notes/page';
import { generateMetadata as profileMetadata } from '@/app/[locale]/dreps/[drepid]/(profile)/layout';
import { generateMetadata as timelineMetadata } from '@/app/[locale]/dreps/[drepid]/(profile)/timeline/layout';
import { generateMetadata as votesMetadata } from '@/app/[locale]/dreps/[drepid]/(profile)/votes/layout';
import { generateMetadata as delegatorsMetadata } from '@/app/[locale]/dreps/[drepid]/(profile)/delegators/layout';
import { ComingLater } from '@/components/layout/ComingLater';
import type { PublicDRepResult } from '@/services/requests/getPublicDRep';
import en from '../../../messages/en.json';
import de from '../../../messages/de.json';
import sw from '../../../messages/sw.json';
import viMessages from '../../../messages/vi.json';
import ja from '../../../messages/ja.json';
import zh from '../../../messages/zh.json';
import { generateMetadata as voterMetadata } from '@/app/[locale]/voters/[voterId]/layout';
import { OG_FALLBACK_IMAGE } from '@/lib/ogImage';
import { profileLookupId } from '@/lib/profileRoute';

const id = 'drep1y2200we9c904un36tzaearntzzl63snffuul9qsk0te4utqfkke0w';
const m = vi.hoisted(() => ({
  lookup: vi.fn(),
  profileNotesFetch: vi.fn(),
  ogHash: vi.fn(async (): Promise<string | null> => null),
}));
vi.mock('@/services/requests/ogImages', () => ({
  getOgImageHash: m.ogHash,
}));
vi.mock('@/hooks/useProfileOwnership', () => ({
  useProfileOwnership: () => ({ state: 'visitor', isOwner: false }),
}));
vi.mock('next-intl/server', () => ({
  getTranslations: async ({
    locale,
    namespace,
  }: {
    locale: string;
    namespace?: string;
  }) =>
    createTranslator({
      locale,
      messages: (
        { en, de, sw, vi: viMessages, ja, zh } as Record<
          string,
          import('next-intl').AbstractIntlMessages
        >
      )[locale],
      namespace: namespace as never,
    }),
}));
vi.mock('@/services/requests/getPublicDRep', () => ({
  getPublicDRep: m.lookup,
}));
vi.mock('@/services/requests/getProfileNotes', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('@/services/requests/getProfileNotes')
  >()),
  getProfileNotes: m.profileNotesFetch,
}));
vi.mock('@/app/[locale]/dreps/[drepid]/not-found', () => ({
  default: () => null,
}));
vi.mock('@/components/dreps/profile/ProfileFrame', () => ({
  ProfileFrame: () => null,
}));

const found = (name: string | null = 'Ada Lovelace'): PublicDRepResult => ({
  status: 'found',
  drep: { view: id, drep_name: name, drep_id: 7 } as never,
});
const titled = (title: string) => ({ absolute: `${title} | 1694.io` });
const params = (locale = 'en', drepid = id) =>
  Promise.resolve({ locale, drepid });

beforeEach(() => {
  vi.clearAllMocks();
  m.ogHash.mockResolvedValue(null);
  m.lookup.mockResolvedValue(found());
});

test.each([
  ['Profile', profileMetadata, ''],
  ['Timeline', timelineMetadata, '/timeline'],
  ['Votes', votesMetadata, '/votes'],
  ['Delegators', delegatorsMetadata, '/delegators'],
] as const)(
  '%s is an indexable page titled with the DRep’s name and its own canonical',
  async (tab, generateMetadata, path) => {
    const meta = await generateMetadata({
      params: params(),
      children: null,
    });
    expect(meta.title).toEqual(titled(`Ada Lovelace – ${tab}`));
    expect(meta.alternates?.canonical).toBe(
      `https://www.1694.io/en/dreps/${id}${path}`,
    );
    expect(meta.alternates?.languages).toBeUndefined();
    expect(meta.robots).toEqual({ index: true, follow: true });
  },
);

test('every profile tab links the DRep’s rendered OG image by its CIP-105 ID and latest hash, else the branded card', async () => {
  const hash = 'e'.repeat(32);
  const ogId = profileLookupId(id)!;
  expect(ogId).not.toBe(id);
  m.ogHash.mockResolvedValue(hash);
  const image = {
    url: `/og/drep/${encodeURIComponent(ogId)}/${hash}.png`,
    width: 1200,
    height: 630,
    alt: 'Ada Lovelace',
  };
  for (const generateMetadata of [profileMetadata, votesMetadata]) {
    const meta = await generateMetadata({ params: params(), children: null });
    expect(meta.openGraph).toMatchObject({
      type: 'profile',
      url: meta.alternates?.canonical,
      images: [image],
    });
    expect(meta.twitter).toMatchObject({
      card: 'summary_large_image',
      images: [image],
    });
  }
  expect(m.ogHash).toHaveBeenCalledWith('drep', ogId, 'en');
  m.ogHash.mockResolvedValue(null);
  const fallback = await profileMetadata({ params: params(), children: null });
  expect(fallback.openGraph?.images).toEqual([OG_FALLBACK_IMAGE]);
});

test('an unknown DRep or an automatic option never links a rendered card', async () => {
  m.ogHash.mockResolvedValue('e'.repeat(32));
  m.lookup.mockResolvedValue({ status: 'not-found' });
  expect(await votesMetadata({ params: params() })).not.toHaveProperty(
    'openGraph',
  );
  m.ogHash.mockClear();
  m.lookup.mockResolvedValue({
    status: 'found',
    drep: { view: 'drep_always_abstain', type: 'voting_option' },
  });
  const meta = await timelineMetadata({
    params: params('en', 'drep_always_abstain'),
  });
  expect(m.ogHash).not.toHaveBeenCalled();
  expect(meta.openGraph?.images).toEqual([OG_FALLBACK_IMAGE]);
});

test('the canonical uses the record’s own ID, whatever form the address used', async () => {
  const meta = await votesMetadata({ params: params('de', 'abcdef') });
  expect(meta.title).toEqual(titled('Ada Lovelace – Abstimmungen'));
  expect(meta.alternates?.canonical).toBe(
    `https://www.1694.io/de/dreps/${id}/votes`,
  );
});

test('Notes is indexable with its own query-free canonical', async () => {
  const meta = await notesMetadata({ params: params() });
  expect(meta.title).toEqual(titled('Ada Lovelace – Notes'));
  expect(meta.alternates?.canonical).toBe(
    `https://www.1694.io/en/dreps/${id}/notes`,
  );
  expect(meta.robots).toEqual({ index: true, follow: true });
});

test.each([
  ['not-found', 'No DRep with this ID'],
  ['failed', 'Votes'],
] as const)(
  'a %s lookup is never indexed and claims no canonical',
  async (status, title) => {
    m.lookup.mockResolvedValue({ status });
    const meta = await votesMetadata({ params: params() });
    expect(meta.title).toEqual(titled(title));
    expect(meta.alternates).toBeUndefined();
    expect(meta.robots).toEqual({ index: false, follow: true });
  },
);

test('an unnamed DRep profile is titled by its missing-name label and an automatic option by its label', async () => {
  m.lookup.mockResolvedValue(found(null));
  expect(
    (await profileMetadata({ params: params(), children: null })).title,
  ).toEqual(titled('No name provided – Profile'));
  m.lookup.mockResolvedValue({
    status: 'found',
    drep: { view: 'drep_always_abstain', type: 'voting_option' },
  });
  expect(
    (
      await timelineMetadata({
        params: params('en', 'drep_always_abstain'),
      })
    ).title,
  ).toEqual(titled('Always Abstain – Timeline'));
});

test('a shared Notes URL server-renders public excerpts and real links without session credentials', async () => {
  m.profileNotesFetch
    .mockResolvedValueOnce(notesPage(23, 10, '14'))
    .mockResolvedValueOnce(notesPage(13, 10, '4'));
  const content = await ProfileNotesPage({
    params: params(),
    searchParams: Promise.resolve({ page: '2' }),
  });
  const tree = (
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={en}>
      {content}
    </NextIntlClientProvider>
  );
  const html = renderToStaticMarkup(tree);
  expect(html).toContain('A plain-language explanation of the vote.');
  expect(html).toContain('Ada Lovelace');
  expect(html).not.toMatch(/Coming soon|Note 3</);
  expect(html).toContain(`href="/en/dreps/${id}/notes?page=3"`);
  expect(
    m.profileNotesFetch.mock.calls.map(([profile, cursor, credentials]) => [
      profile,
      cursor,
      credentials,
    ]),
  ).toEqual([
    [7, null, 'omit'],
    [7, '14', 'omit'],
  ]);
  const { container } = render(tree);
  expect(screen.getAllByRole('article')).toHaveLength(20);
  expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
  expect(container).not.toHaveTextContent('Coming soon');
});

test('a deep ?page= value seeds a bounded number of pages on the server', async () => {
  m.profileNotesFetch.mockImplementation(
    async (_profile: number, cursor: string | null) =>
      notesPage(
        cursor ? Number(cursor) - 1 : 2000,
        10,
        String(cursor ? Number(cursor) - 10 : 1990),
        5000,
      ),
  );
  await ProfileNotesPage({
    params: params(),
    searchParams: Promise.resolve({ page: '9999' }),
  });
  expect(m.profileNotesFetch).toHaveBeenCalledTimes(SERVER_NOTES_PAGES);
});

test('the embedded placeholder has no trail or home button of its own', () => {
  render(
    <ComingLater
      embedded
      badge="Coming soon"
      title="Notes"
      description="Soon."
    />,
  );
  expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  expect(screen.queryByRole('link')).not.toBeInTheDocument();
});

test('profile description uses only published biography from the public record', async () => {
  m.lookup.mockResolvedValue({
    status: 'found',
    drep: {
      view: id,
      metadata: {
        json_metadata: {
          body: { givenName: '山田 太郎', bio: 'Published biography.' },
        },
      },
    },
  });
  const metadata = await profileMetadata({ params: params(), children: null });
  expect(metadata.title).toEqual(titled('山田 太郎 – Profile'));
  expect(metadata.description).toBe(
    'Public DRep profile for 山田 太郎. Published biography.',
  );
});

test('profile description keeps link text only and has no trailing space without a biography', async () => {
  m.lookup.mockResolvedValue({
    status: 'found',
    drep: {
      view: id,
      metadata: {
        json_metadata: {
          body: {
            givenName: 'Ada',
            bio: 'See [my site](https://example.org/ada) **now**.',
          },
        },
      },
    },
  });
  expect(
    (await profileMetadata({ params: params(), children: null })).description,
  ).toBe('Public DRep profile for Ada. See my site now.');
  m.lookup.mockResolvedValue({
    status: 'found',
    drep: {
      view: id,
      metadata: { json_metadata: { body: { givenName: 'Ada' } } },
    },
  });
  expect(
    (await profileMetadata({ params: params(), children: null })).description,
  ).toBe('Public DRep profile for Ada.');
});

test.each(Object.entries({ en, de, sw, vi: viMessages, ja, zh }))(
  '%s metadata translates frames, not names or source quotations',
  async (locale, catalog) => {
    m.lookup.mockResolvedValue({
      status: 'found',
      drep: {
        view: id,
        metadata: {
          json_metadata: {
            body: { givenName: '山田 Amina', bio: 'Elimu kwa wote' },
          },
        },
      },
    });
    const meta = await profileMetadata({
      params: params(locale),
      children: null,
    });
    expect(meta.title).toEqual(
      titled(`山田 Amina – ${catalog.profileFrame.tabs.profile}`),
    );
    expect(meta.description).toBe(
      createTranslator({ locale, messages: catalog })(
        'profilePublic.description',
        { name: '山田 Amina', summary: 'Elimu kwa wote' },
      ),
    );
    const voter = await voterMetadata({
      params: Promise.resolve({ locale, voterId: 'stake_test' }),
    });
    expect(voter.title).toBe(catalog.voter.voter);
    expect(voter.robots).toEqual({ index: false, follow: true });
    m.lookup.mockResolvedValue({
      status: 'found',
      drep: { view: 'drep_always_abstain', type: 'voting_option' },
    });
    const auto = await profileMetadata({
      params: params(locale, 'drep_always_abstain'),
      children: null,
    });
    expect(auto.title).toEqual(
      titled(
        `${catalog.directory.list.abstain} – ${catalog.profileFrame.tabs.profile}`,
      ),
    );
  },
);
