import fixture from '../../../cypress/fixtures/governance-action-route.json';
import { governanceActionNodeId } from '@/lib/governanceActionStructuredData';
import { governanceActionDetailRecord } from '@/services/requests/governanceActionDetail.contract';
import { getGovernanceActionDetail } from '@/services/requests/governanceActions';
import en from '../../../messages/en.json';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { createTranslator, NextIntlClientProvider } from 'next-intl';
import { afterEach, expect, test, vi } from 'vitest';
import { locales, type Locale } from '@/constants/locales';
import { getLocaleMessages } from '@/i18n/messages';
import { expectNoAxeViolations } from '../components/ui/helpers';
import { GovernanceActionFrame } from '@/components/governance/GovernanceActionFrame';
import {
  actionFrameLabels,
  defaultActionBody,
} from '@/lib/governanceActionPage';
import { actionTypeHref } from '@/lib/governanceActionTypes';
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
import * as list from '@/app/[locale]/cardano-governance-actions/page';
import * as action from '@/app/(public-actions)/[locale]/cardano-governance-actions/[id]/page';
import * as work from '@/app/(public-actions)/[locale]/cardano-governance-actions/[id]/work/page';
import * as votes from '@/app/(public-actions)/[locale]/cardano-governance-actions/[id]/votes/page';
import * as status from '@/app/(public-actions)/[locale]/governance-action-status/page';
import {
  getGovernanceAction,
  getGovernanceActionVotes,
} from '@/services/requests/governanceActions';
import { getOgImageHash } from '@/services/requests/ogImages';
import { OG_FALLBACK_IMAGE } from '@/lib/ogImage';
vi.mock('@/components/votingCenter/useVotingCenter', () => ({
  useAccountBoundSession: () => ({ session: { data: null } }),
}));

vi.mock('@/services/requests/ogImages', () => ({
  getOgImageHash: vi.fn(async () => null),
}));

vi.mock('@/services/requests/governanceActions', () => ({
  getGovernanceAction: vi.fn(),
  getGovernanceActionDetail: vi.fn(),
  getGovernanceActions: vi.fn(async () => ({ kind: 'unavailable' })),
  getGovernanceActionVotes: vi.fn(async () => ({ kind: 'unavailable' })),
  getGovernanceActionWork: vi.fn(async () => ({ kind: 'unavailable' })),
}));
vi.mock('next-intl/server', () => ({
  getTranslations: async (
    options?:
      | 'shell'
      | 'governanceActionRoutes'
      | { locale?: Locale; namespace?: 'shell' | 'governanceActionRoutes' },
  ) => {
    const locale =
      typeof options === 'object' ? (options.locale ?? 'en') : 'en';
    const namespace =
      typeof options === 'string' ? options : options?.namespace;
    return createTranslator({
      locale,
      messages: (await getLocaleMessages(locale)) as typeof en,
      namespace,
    });
  },
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  usePathname: () => '/en/cardano-governance-actions',
  useRouter: () => ({ prefetch: vi.fn() }),
  notFound: () => {
    throw new Error('NOT_FOUND');
  },
  redirect: (url: string) => {
    throw new Error(`TEMPORARY ${url}`);
  },
  permanentRedirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
}));
afterEach(() => vi.resetAllMocks());

function renderActionPage(
  view: ReactNode,
  messages: Awaited<ReturnType<typeof getLocaleMessages>>,
) {
  const client = new QueryClient();
  client.setQueryDefaults(['public-network-sentiment'], { enabled: false });
  return render(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="en" messages={messages}>
        {view}
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

const pageScripts = (container: HTMLElement) =>
  Array.from(
    container.querySelectorAll('script[type="application/ld+json"]'),
    (script) => JSON.parse(script.textContent ?? ''),
  );

const id = canonicalGovernanceActionId('ab'.repeat(32))!;
const record = {
  id,
  title:
    'A very long published action title about the future of Cardano & governance',
  type: 'info' as const,
  votes: {
    votingBodies: ['spo' as const, 'committee' as const],
    bootstrapPhase: false,
  },
};
test('body defaults follow eligibility in DReps, pools, committee order, never response order', () => {
  expect(defaultActionBody(record)).toBe('pools');
  expect(
    defaultActionBody({ ...record, votes: { votingBodies: ['committee'] } }),
  ).toBe('committee');
  expect(
    defaultActionBody({
      ...record,
      votes: { votingBodies: ['committee', 'drep', 'spo'] },
    }),
  ).toBe('dreps');
  expect(
    defaultActionBody({
      ...record,
      votes: { votingBodies: ['drep', 'committee'], bootstrapPhase: true },
    }),
  ).toBe('committee');
});
for (const locale of locales.variants)
  test(`${locale}: titles, canonical state, noindex and one list heading replace ComingLater`, async () => {
    const messages = await getLocaleMessages(locale);
    const params = Promise.resolve({ locale });
    const metadata = await list.generateMetadata({
      params,
      searchParams: Promise.resolve({
        q: 'Ada & +',
        type: 'info',
        status: 'wrong',
        page: '2',
        tracking: 'remove',
      }),
    });
    const t = createTranslator({ locale, messages: messages as typeof en });
    expect(metadata.title).toBe(t('governanceActionRoutes.listTitle'));
    expect(metadata.robots).toEqual({ index: false, follow: true });
    expect(metadata.alternates?.canonical).toBe(
      `https://www.1694.io/${locale}/cardano-governance-actions?q=Ada+%26+%2B&type=info&page=2`,
    );
    const view = await list.default({
      params,
      searchParams: Promise.resolve({}),
    });
    const { container } = await act(async () =>
      render(
        <NextIntlClientProvider locale={locale} messages={messages}>
          {view}
        </NextIntlClientProvider>,
      ),
    );
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(await screen.findByRole('heading', { level: 2 })).toHaveTextContent(
      t('governanceActionList.unavailable'),
    );
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      t('governanceActionRoutes.listTitle'),
    );
    expect(container.querySelector('[data-coming-later]')).toBeNull();
    if (locale === 'en') await expectNoAxeViolations(container);
  });
test('desktop and mobile action/votes trails have the specified hierarchy and published source title', async () => {
  const messages = await getLocaleMessages('en');
  const labels = await actionFrameLabels('en');
  for (const kind of ['action', 'votes'] as const) {
    const { container, unmount } = render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <GovernanceActionFrame
          {...(kind === 'votes'
            ? { kind, actionPath: `/cardano-governance-actions/${id}` }
            : { kind })}
          title={kind === 'action' ? record.title : 'Who voted'}
          actionTitle={record.title}
          labels={labels}
        />
      </NextIntlClientProvider>,
    );
    const trails = [...container.querySelectorAll('nav')];
    expect(trails).toHaveLength(2);
    expect(
      [...trails[0].querySelectorAll('li')].map((li) =>
        li.textContent?.replace(/^\//, ''),
      ),
    ).toEqual([
      'Home',
      'Proposals',
      'On chain',
      record.title,
      ...(kind === 'votes' ? ['Votes'] : []),
    ]);
    expect(
      [...trails[1].querySelectorAll('li')].map((li) =>
        li.textContent?.replace(/^\//, ''),
      ),
    ).toEqual(
      kind === 'action'
        ? ['On chain', 'Governance action']
        : ['Governance action', 'Votes'],
    );
    expect(trails[0].querySelectorAll('a')).toHaveLength(
      kind === 'action' ? 2 : 3,
    );
    expect(container.querySelector('h1')).toHaveTextContent(
      kind === 'action' ? record.title : 'Who voted',
    );
    expect(trails[0].querySelector('[lang="und"]')).toHaveAttribute(
      'translate',
      'no',
    );
    unmount();
  }
});
test('record and votes frames derive titles and body-default canonicals from the same validated action', async () => {
  vi.mocked(getGovernanceAction).mockResolvedValue({
    kind: 'ok',
    data: record,
  });
  vi.mocked(getGovernanceActionDetail).mockResolvedValue({
    kind: 'ok',
    data: {
      ...governanceActionDetailRecord.parse(fixture.record),
      title: record.title,
    },
  });
  const params = Promise.resolve({ locale: 'en' as const, id });
  const actionMetadata = await action.generateMetadata({ params });
  expect(actionMetadata.title).toBe(record.title);
  expect(actionMetadata.description).toBe(fixture.record.anchor.abstract);
  expect(actionMetadata.alternates?.canonical).toBe(
    `https://www.1694.io/en/cardano-governance-actions/${id}`,
  );
  expect(actionMetadata.robots).toEqual({ index: true, follow: true });
  const translated = Promise.resolve({ locale: 'de' as const, id });
  expect(
    (await action.generateMetadata({ params: translated })).robots,
  ).toEqual({ index: false, follow: true });
  const parsed = governanceActionDetailRecord.parse(fixture.record);
  vi.mocked(getGovernanceActionDetail).mockResolvedValueOnce({
    kind: 'ok',
    data: {
      ...parsed,
      anchor: {
        ...parsed.anchor,
        abstract: `Long\n\n  abstract ${'word '.repeat(600)}`,
      },
    },
  });
  const long = (await action.generateMetadata({ params })).description;
  expect(long?.length).toBeLessThanOrEqual(160);
  expect(long).toMatch(/^Long abstract word .*…$/);
  vi.mocked(getGovernanceActionDetail).mockResolvedValueOnce({
    kind: 'ok',
    data: { ...parsed, anchor: { ...parsed.anchor, abstract: null } },
  });
  expect(await action.generateMetadata({ params })).not.toHaveProperty(
    'description',
  );
  const voteProps = {
    params,
    searchParams: Promise.resolve({
      body: 'pools',
      vote: 'yes',
      sort: 'newest',
      page: '3',
    }),
  };
  const metadata = await votes.generateMetadata(voteProps);
  expect(metadata.title).toBe(`Who voted · ${record.title}`);
  expect(metadata.alternates?.canonical).toBe(
    `https://www.1694.io/en/cardano-governance-actions/${id}/votes?vote=yes&sort=newest&page=3`,
  );
  const messages = await getLocaleMessages('en');
  const actionView = await action.default({ params });
  const { unmount } = await act(async () =>
    renderActionPage(actionView, messages),
  );
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
    record.title,
  );
  expect(
    await screen.findByRole('heading', {
      level: 3,
      name: 'We could not load the votes',
    }),
  ).toBeInTheDocument();
  // The main column shows tally, surveys, network sentiment, then voters.
  const main = document.querySelector('[data-action-main]')!;
  const headings = [...main.querySelectorAll('h2')].map(
    (heading) => heading.textContent,
  );
  const votesHeading = headings.indexOf('Votes');
  expect(headings.slice(votesHeading, votesHeading + 4)).toEqual([
    'Votes',
    en.surveyLinks.surveys,
    en.votingCenter.actionSentiment.network,
    'Who voted',
  ]);
  expect(
    vi
      .mocked(getGovernanceActionVotes)
      .mock.calls.filter(([, state]) => state.sort === 'newest')
      .map(([, state]) => state.body),
  ).toEqual(['dreps', 'pools', 'committee']);
  // DRep rationales are read oldest first: the order they were submitted.
  expect(
    vi
      .mocked(getGovernanceActionVotes)
      .mock.calls.filter(([, state]) => state.sort === 'oldest')
      .map(([, state]) => state.body),
  ).toEqual(['dreps']);
  unmount();
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      {await votes.default(voteProps)}
    </NextIntlClientProvider>,
  );
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
    'Who voted',
  );
});
test('a treasury action tally outage keeps the action visible and offers a retry without requesting voter rows', async () => {
  vi.mocked(getGovernanceActionDetail).mockResolvedValueOnce({
    kind: 'ok',
    data: governanceActionDetailRecord.parse({
      ...fixture.record,
      type: 'treasury-withdrawal',
      votes: {
        votingBodies: [],
        tallies: [],
        cast: [],
        tallyState: 'unavailable',
        evaluationEpoch: null,
        bootstrapPhase: null,
        securityRelevant: null,
      },
    }),
  });
  const params = Promise.resolve({ locale: 'en' as const, id });
  const view = await action.default({ params });
  const messages = await getLocaleMessages('en');
  await act(async () => {
    renderActionPage(view, messages);
  });
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
    fixture.record.title,
  );
  expect(
    within(screen.getByRole('region', { name: 'Votes' })).getByText(
      'We could not load the votes',
    ),
  ).toBeVisible();
  expect(
    screen.getByRole('heading', { name: 'We could not load the votes' }),
  ).toBeVisible();
  expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled();
  expect(getGovernanceActionVotes).not.toHaveBeenCalled();
});
test('a pending votes read does not hold back the action page; the card streams in', async () => {
  vi.mocked(getGovernanceActionDetail).mockResolvedValue({
    kind: 'ok',
    data: governanceActionDetailRecord.parse(fixture.record),
  });
  let settle!: (read: { kind: 'unavailable' }) => void;
  const pending = new Promise<{ kind: 'unavailable' }>(
    (resolve) => (settle = resolve),
  );
  vi.mocked(getGovernanceActionVotes).mockImplementation(() => pending);
  const params = Promise.resolve({ locale: 'en' as const, id });
  const messages = await getLocaleMessages('en');
  const actionView = await action.default({ params });
  await act(async () => {
    renderActionPage(actionView, messages);
  });
  expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
  expect(
    screen.queryByRole('heading', { level: 2, name: 'Who voted' }),
  ).toBeNull();
  await act(async () => settle({ kind: 'unavailable' }));
  expect(
    await screen.findByRole('heading', { level: 2, name: 'Who voted' }),
  ).toBeInTheDocument();
});
const earlier =
  'gov_action1cadmygtqv6r64pvwezw859wg36wpwp209cz94cc7ej9fdp7dyphqq58n5ur';
test.each([
  ['voting', 'treasury-withdrawal'],
  ['enacted', 'treasury-withdrawal'],
  ['enacted', 'hard-fork', 'in_force', 'still in force', 'InForce'],
  [
    'enacted',
    'parameter-change',
    'partially_in_force',
    'still partly in force',
    'PartiallyInForce',
  ],
  [
    'enacted',
    'committee-update',
    'not_in_force',
    'no longer in force',
    'NotInForce',
  ],
] as const)(
  'the indexed %s %s page describes the action in the words of its badges',
  async (status, type, state?, shown?, published?) => {
    vi.mocked(getGovernanceActionDetail).mockResolvedValue({
      kind: 'ok',
      data: governanceActionDetailRecord.parse({
        ...fixture.record,
        status,
        type,
        force: state && {
          state,
          replacedBy: [],
          replaces: [{ id: earlier, title: null, effect: 'repeals' }],
        },
      }),
    });
    vi.mocked(getGovernanceActionVotes).mockResolvedValue({
      kind: 'unavailable',
    });
    const show = async (locale: Locale) => {
      const params = Promise.resolve({ locale, id });
      const { robots } = await action.generateMetadata({ params });
      const page = await action.default({ params });
      const messages = await getLocaleMessages('en');
      const view = await act(async () => renderActionPage(page, messages));
      return { robots, ...view };
    };
    const english = await show('en');
    expect(english.robots).toMatchObject({ index: true });
    const badges = Array.from(
      english.container.querySelectorAll('[data-action-badges] > *'),
      (badge) => badge.textContent,
    );
    const [graph, ...others] = pageScripts(english.container);
    expect(others).toEqual([]);
    expect(graph['@graph'].at(-1)).toMatchObject({
      '@type': 'Legislation',
      name: screen.getByRole('heading', { level: 1 }).textContent,
      legislationType: {
        '@id': `https://www.1694.io${actionTypeHref(type)}`,
        name: badges[0],
      },
      creativeWorkStatus: badges[1],
    });
    // The markup says only what the page does: the same answer, and the same link.
    const subject = graph['@graph'].at(-1);
    if (status === 'enacted') {
      const note = english.container.querySelector('[data-step-note]');
      expect(note?.textContent).toBe(
        shown ? `This action is ${shown}.` : undefined,
      );
      expect(subject.legislationLegalForce).toBe(
        published && `https://schema.org/${published}`,
      );
      const link = english.container.querySelector(
        '[data-relation="replaces"] a',
      );
      expect(link?.getAttribute('href')?.split('/').at(-1)).toBe(
        state && earlier,
      );
      expect(subject.legislationRepeals).toEqual(
        state && [{ '@id': governanceActionNodeId(earlier) }],
      );
    }
    expect(
      screen.getByRole('link', { name: `${badges[0]}: what this type means` }),
    ).toHaveAttribute('href', `/en${actionTypeHref(type)}`);
    english.unmount();
    const german = await show('de');
    expect(german.robots).toMatchObject({ index: false });
    expect(pageScripts(german.container)).toEqual([]);
    german.unmount();
  },
);
test('client route misses are not a successful empty action shell', async () => {
  vi.mocked(getGovernanceAction).mockResolvedValue({ kind: 'not-found' });
  vi.mocked(getGovernanceActionDetail).mockResolvedValue({ kind: 'not-found' });
  const params = Promise.resolve({ locale: 'en' as const, id });
  const { container } = renderActionPage(
    await action.default({ params }),
    await getLocaleMessages('en'),
  );
  expect(
    screen.getByRole('heading', { name: 'Governance action not found' }),
  ).toBeVisible();
  expect(pageScripts(container)).toEqual([]);
  await expect(
    votes.default({ params, searchParams: Promise.resolve({}) }),
  ).rejects.toThrow('NOT_FOUND');
});
test('error surface metadata uses the error as the localized title and stays noindex', async () => {
  const params = Promise.resolve({ locale: 'de' as const });
  const metadata = await status.generateMetadata({
    params,
    searchParams: Promise.resolve({ status: '503' }),
  });
  const t = createTranslator({
    locale: 'de',
    messages: (await getLocaleMessages('de')) as typeof en,
  });
  expect(metadata.title).toBe(t('governanceActionStates.unavailable'));
  expect(metadata.robots).toEqual({ index: false, follow: true });
});

test('votes metadata indexes only the default public ordering, including crawlable later pages', async () => {
  vi.mocked(getGovernanceAction).mockResolvedValue({
    kind: 'ok',
    data: record,
  });
  const params = Promise.resolve({ locale: 'en' as const, id });
  const cases: [Record<string, string>, boolean][] = [
    [{}, true],
    [{ page: '2' }, true],
    [{ q: 'Alice' }, false],
    [{ vote: 'yes' }, false],
    [{ sort: 'newest' }, false],
    [{ body: 'committee' }, false],
  ];
  for (const [searchParams, index] of cases) {
    const metadata = await votes.generateMetadata({
      params,
      searchParams: Promise.resolve(searchParams),
    });
    expect(metadata.robots, JSON.stringify(searchParams)).toEqual({
      index,
      follow: true,
    });
    expect(metadata.title).toBe(`Who voted · ${record.title}`);
    expect(metadata.alternates?.canonical).toContain(
      `/en/cardano-governance-actions/${id}/votes`,
    );
  }
});

test('votes page labels its action link with the catalogued, localized term', async () => {
  vi.mocked(getGovernanceAction).mockResolvedValue({
    kind: 'ok',
    data: record,
  });
  vi.mocked(getGovernanceActionDetail).mockResolvedValue({
    kind: 'unavailable',
  });
  const props = {
    params: Promise.resolve({ locale: 'de' as const, id }),
    searchParams: Promise.resolve({}),
  };
  const messages = (await getLocaleMessages('de')) as typeof en;
  render(
    <NextIntlClientProvider locale="de" messages={messages}>
      {await votes.default(props)}
    </NextIntlClientProvider>,
  );
  const link = screen
    .getAllByRole('link', { name: record.title })
    .find((element) => element.closest('p'));
  expect(link?.closest('p')).toHaveTextContent(
    `${messages.governanceActionRoutes.actionTitle} · ${record.title}`,
  );
});

test('votes page starts its freshness read alongside the action frame read', async () => {
  let settle!: (read: { kind: 'ok'; data: typeof record }) => void;
  vi.mocked(getGovernanceAction).mockImplementation(
    () => new Promise((resolve) => (settle = resolve)),
  );
  vi.mocked(getGovernanceActionDetail).mockResolvedValue({
    kind: 'unavailable',
  });
  const page = votes.default({
    params: Promise.resolve({ locale: 'en' as const, id }),
    searchParams: Promise.resolve({}),
  });
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(getGovernanceActionDetail).toHaveBeenCalledWith(id);
  settle({ kind: 'ok', data: record });
  await page;
});

test('the action page links its rendered OG image by the latest stored hash, else the branded card', async () => {
  const hash = 'f'.repeat(32);
  vi.mocked(getGovernanceActionDetail).mockResolvedValue({
    kind: 'ok',
    data: {
      ...governanceActionDetailRecord.parse(fixture.record),
      title: record.title,
    },
  });
  vi.mocked(getOgImageHash).mockResolvedValueOnce(hash);
  const params = Promise.resolve({ locale: 'en' as const, id });
  const metadata = await action.generateMetadata({ params });
  expect(getOgImageHash).toHaveBeenCalledWith('governance-action', id, 'en');
  const image = {
    url: `/og/governance-action/${encodeURIComponent(id)}/${hash}.png`,
    width: 1200,
    height: 630,
    alt: record.title,
  };
  expect(metadata.openGraph).toMatchObject({
    title: record.title,
    url: `https://www.1694.io/en/cardano-governance-actions/${id}`,
    images: [image],
  });
  expect(metadata.twitter).toMatchObject({
    card: 'summary_large_image',
    images: [image],
  });
  vi.mocked(getOgImageHash).mockResolvedValueOnce(null);
  const fallback = await action.generateMetadata({ params });
  expect(fallback.openGraph?.images).toEqual([OG_FALLBACK_IMAGE]);
  vi.mocked(getGovernanceActionDetail).mockResolvedValueOnce({
    kind: 'not-found',
  });
  vi.mocked(getOgImageHash).mockResolvedValueOnce(hash);
  const missing = await action.generateMetadata({ params });
  expect(missing).not.toHaveProperty('openGraph');
  expect(missing.robots).toEqual({ index: false, follow: true });
});

const funded = () =>
  governanceActionDetailRecord.parse({
    ...fixture.record,
    id,
    title: 'IO: Consensus Initiative',
    status: 'enacted',
    type: 'treasury-withdrawal',
  });
test.each(locales.variants)(
  '%s: Work done has its own title, description, address and share image, and is not listed',
  async (locale) => {
    const hash = 'e'.repeat(32);
    vi.mocked(getGovernanceActionDetail).mockResolvedValue({
      kind: 'ok',
      data: funded(),
    });
    vi.mocked(getOgImageHash).mockResolvedValue(hash);
    const messages = (await getLocaleMessages(locale)) as typeof en;
    const metadata = await work.generateMetadata({
      params: Promise.resolve({ locale, id }),
    });
    const title = `${messages.governanceActionRoutes.workTitle} · IO: Consensus Initiative`;
    const url = `https://www.1694.io/${locale}/cardano-governance-actions/${id}/work`;
    expect(getOgImageHash).toHaveBeenCalledWith(
      'governance-action-work',
      id,
      locale,
    );
    expect(metadata.title).toBe(title);
    expect(metadata.description).toContain('IO: Consensus Initiative');
    expect(metadata.description).not.toBe(fixture.record.anchor.abstract);
    expect(metadata.alternates?.canonical).toBe(url);
    expect(metadata.robots).toEqual({ index: false, follow: true });
    expect(metadata.openGraph).toMatchObject({
      title,
      description: metadata.description,
      url,
      images: [
        {
          url: `/og/governance-action-work/${id}/${hash}${locale === 'en' ? '' : `.${locale}`}.png`,
          alt: title,
        },
      ],
    });
  },
);
test('Work done sends an alias to its own address, and an action without the tab to its page', async () => {
  const alias = Promise.resolve({
    locale: 'en' as const,
    id: `${'ab'.repeat(32)}#0`,
  });
  await expect(work.default({ params: alias })).rejects.toThrow(
    `REDIRECT /en/cardano-governance-actions/${id}/work`,
  );
  const params = Promise.resolve({ locale: 'en' as const, id });
  for (const over of [
    { status: 'ratified' as const },
    { type: 'info' as const },
  ]) {
    vi.mocked(getGovernanceActionDetail).mockResolvedValueOnce({
      kind: 'ok',
      data: { ...funded(), ...over },
    });
    await expect(work.default({ params })).rejects.toThrow(
      `TEMPORARY /en/cardano-governance-actions/${id}`,
    );
  }
  vi.mocked(getGovernanceActionDetail).mockResolvedValue({
    kind: 'ok',
    data: funded(),
  });
  await expect(work.default({ params })).resolves.toBeTruthy();
});
