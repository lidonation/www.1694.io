import { render, screen } from '@testing-library/react';
import { createTranslator } from 'next-intl';
import { beforeEach, expect, test, vi } from 'vitest';
import ProfileNotesPage, {
  generateMetadata as notesMetadata,
} from '@/app/[locale]/dreps/[drepid]/notes/page';
import { generateMetadata as profileMetadata } from '@/app/[locale]/dreps/[drepid]/layout';
import { generateMetadata as timelineMetadata } from '@/app/[locale]/dreps/[drepid]/timeline/layout';
import { generateMetadata as votesMetadata } from '@/app/[locale]/dreps/[drepid]/votes/layout';
import { generateMetadata as delegatorsMetadata } from '@/app/[locale]/dreps/[drepid]/delegators/layout';
import { ComingLater } from '@/components/layout/ComingLater';
import type { PublicDRepResult } from '@/services/requests/getPublicDRep';
import { expectNoAxeViolations } from '../components/ui/helpers';
import en from '../../../messages/en.json';
import de from '../../../messages/de.json';
import sw from '../../../messages/sw.json';
import viMessages from '../../../messages/vi.json';
import ja from '../../../messages/ja.json';
import zh from '../../../messages/zh.json';
import { generateMetadata as voterMetadata } from '@/app/[locale]/voters/[voterId]/layout';

const id = 'drep1y2200we9c904un36tzaearntzzl63snffuul9qsk0te4utqfkke0w';
const m = vi.hoisted(() => ({
  lookup: vi.fn(),
  notesRequest: vi.fn(),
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
        { en, de, sw, vi: viMessages, ja, zh } as Record<string, typeof en>
      )[locale],
      namespace: namespace as never,
    }),
}));
vi.mock('@/services/requests/getPublicDRep', () => ({
  getPublicDRep: m.lookup,
}));
vi.mock('@/services/requests/getNotes', () => ({ getNotes: m.notesRequest }));
vi.mock('@/app/[locale]/dreps/[drepid]/not-found', () => ({
  default: () => null,
}));
vi.mock('@/components/dreps/profile/ProfileFrame', () => ({
  ProfileFrame: () => null,
}));

const found = (name: string | null = 'Ada Lovelace'): PublicDRepResult => ({
  status: 'found',
  drep: { view: id, drep_name: name } as never,
});
const titled = (title: string) => ({ absolute: `${title} | 1694.io` });
const params = (locale = 'en', drepid = id) =>
  Promise.resolve({ locale, drepid });

beforeEach(() => {
  vi.clearAllMocks();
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
    expect(Object.keys(meta.alternates?.languages ?? {})).toHaveLength(6);
    expect(meta.robots).toEqual({ index: true, follow: true });
  },
);

test('the canonical uses the record’s own ID, whatever form the address used', async () => {
  const meta = await votesMetadata({ params: params('de', 'abcdef') });
  expect(meta.title).toEqual(titled('Ada Lovelace – Abstimmungen'));
  expect(meta.alternates?.canonical).toBe(
    `https://www.1694.io/de/dreps/${id}/votes`,
  );
});

test('Notes has a real title and canonical but is not indexed', async () => {
  const meta = await notesMetadata({ params: params() });
  expect(meta.title).toEqual(titled('Ada Lovelace – Notes'));
  expect(meta.alternates?.canonical).toBe(
    `https://www.1694.io/en/dreps/${id}/notes`,
  );
  expect(meta.robots).toEqual({ index: false, follow: true });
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

test('the Notes tab is a coming-soon placeholder that names the DRep and requests no notes', async () => {
  const { container } = render(await ProfileNotesPage({ params: params() }));
  expect(screen.getByText('Coming soon')).toBeVisible();
  expect(
    screen.getByRole('heading', { level: 3, name: 'Notes' }),
  ).toBeVisible();
  expect(
    screen.getByText(
      'Ada Lovelace’s notes will be listed here. Their votes and delegation changes are on the Timeline.',
    ),
  ).toBeVisible();
  expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
  expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  expect(screen.queryByRole('link')).not.toBeInTheDocument();
  expect(container.textContent).not.toMatch(/\d/);
  expect(m.notesRequest).not.toHaveBeenCalled();
  await expectNoAxeViolations(container);
});

test('the placeholder still renders when the record could not be read', async () => {
  m.lookup.mockResolvedValue({ status: 'failed' });
  render(await ProfileNotesPage({ params: params('de') }));
  expect(screen.getByText('Demnächst verfügbar')).toBeVisible();
  expect(screen.getByText(/drep1y2200…fkke0w/)).toBeVisible();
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
