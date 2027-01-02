import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { EntityBodyOfWork } from '@/components/entities/EntityBodyOfWork';
import { EntityProfile } from '@/components/entities/EntityProfile';
import type { EntityProfile as Profile } from '@/lib/entityProfile';
import type { EntityBodyOfWork as Work } from '@/lib/entityBodyOfWork';
import profileFixture from '../../../../cypress/fixtures/entity-profile.json';
import workFixture from '../../../../cypress/fixtures/entity-body-of-work.json';
import en from '../../../../messages/en.json';
import { expectNoAxeViolations } from '../ui/helpers';

const access = vi.hoisted(() => ({ isManager: false }));
vi.mock('@/components/entities/EntityOwnership', () => ({
  useEntityAccess: () => access,
  EntityOwnershipBand: () => null,
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  usePathname: () =>
    '/en/cardano-treasury-funded-entities/kijani-labs/body-of-work',
}));

const kijani = profileFixture as Profile;
const work = workFixture as unknown as Work;
const nothing: Work = {
  groups: [],
  repositories: [],
  awardsWithoutWork: [],
  apps: [],
  commits: null,
  sources: { funding: [], github: null, leaderboard: null },
};
const answer = (body: unknown, status = 200) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(body), { status })),
  );
const withMessages = (ui: React.ReactNode, client = new QueryClient()) =>
  render(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider
        locale="en"
        messages={en}
        timeZone="UTC"
        now={new Date('2026-12-29T00:00:00Z')}
      >
        {ui}
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
async function view(body: unknown = work, status?: number) {
  answer(body, status);
  const result = withMessages(<EntityBodyOfWork profile={kijani} />);
  await waitFor(() =>
    expect(
      result.container.querySelector('[data-entity-work-state="loading"]'),
    ).toBeNull(),
  );
  return result;
}
const table = () => screen.getByRole('table', { name: 'Code and funding' });
const rows = () => within(table()).getAllByRole('row').slice(1);
const row = (name: string | RegExp) =>
  rows().find((node) =>
    within(node).getByRole('rowheader').textContent!.match(name),
  )!;
const section = (name: string) =>
  document.querySelector<HTMLElement>(`[data-work-section="${name}"]`)!;

beforeEach(() => {
  access.isManager = false;
});
afterEach(() => vi.unstubAllGlobals());

test('the tab sits between Profile and Record, and the page passes axe', async () => {
  const { container } = await view();
  const tabs = within(
    screen.getByRole('navigation', { name: 'Entity sections' }),
  ).getAllByRole('link');
  expect(tabs.map((tab) => tab.textContent)).toEqual([
    'Profile',
    'Body of work',
    'Record',
  ]);
  expect(tabs[1]).toHaveAttribute('aria-current', 'page');
  expect(vi.mocked(fetch).mock.calls[0][0]).toMatch(
    /\/entities\/kijani-labs\/body-of-work$/,
  );
  expect(
    screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent),
  ).toEqual([
    'Used on Cardano',
    'Where the funding came from',
    'Code and funding',
    'Where this comes from',
  ]);
  // The site's own pages stop at h3.
  expect(container.querySelector('h4, h5, h6')).toBeNull();
  await expectNoAxeViolations(container);
}, 20_000);

test('a repository shows two awards and keeps the rest behind a button', async () => {
  await view();
  const indexer = row(/kijani\/indexer/);
  expect(
    within(indexer).getByRole('link', { name: /Kijani indexer: a year/ }),
  ).toHaveAttribute(
    'href',
    expect.stringContaining('/cardano-governance-actions/gov_action1'),
  );
  expect(indexer).toHaveTextContent('₳ 220,914.00 withdrawn');
  expect(indexer).toHaveTextContent('has reached the entity so far');
  // Only the unchecked link asks for a check.
  expect(
    within(indexer).getAllByText('Suggested link, waiting for a check'),
  ).toHaveLength(1);
  expect(indexer).toHaveTextContent('Also linked to the app Kijani Swap');
  expect(within(indexer).queryByText('Kijani pools on PRIME')).toBeNull();
  fireEvent.click(
    within(indexer).getByRole('button', {
      name: '1 more award: kijani/indexer',
    }),
  );
  expect(within(indexer).getByText('Kijani pools on PRIME')).toBeVisible();
  expect(indexer).toHaveTextContent('Amount not published');
  expect(indexer).toHaveTextContent(
    'Linked to all of kijani, not to this repository alone',
  );
});

test('each kind of row says plainly what it is', async () => {
  await view();
  const shared = row(/pragma-org\/amaru/);
  expect(shared).toHaveTextContent(
    'Shared repository: its commits count every contributor',
  );
  expect(shared).toHaveTextContent('Commits in 52 of 52 weeks · 2 versions');
  const quiet = row(/school-node/);
  expect(quiet).toHaveTextContent('No commits on the main branch in 12 months');
  expect(quiet).toHaveTextContent(
    'We could not read the details of this award just now.',
  );
  const award = row(/Member round/);
  expect(award).toHaveTextContent('No work linked yet');
  expect(award).toHaveTextContent(
    'Shared with another entity, so the amount is in no total.',
  );
  // Nothing to check about an award that is linked to nothing.
  expect(award).not.toHaveTextContent('waiting for a check');
  expect(row(/kijani\/website/)).toHaveTextContent('No funding linked');
  expect(row(/new-idea/)).toHaveTextContent(
    'We have not read the activity of this repository yet.',
  );
  expect(row(/new-idea/)).not.toHaveTextContent('No commits');
  expect(row(/old-explorer/)).toHaveTextContent(
    'GitHub has not shown this repository since 1 February 2026',
  );
  expect(table()).not.toHaveTextContent(/inactive/i);
});

const reach = (name: RegExp) =>
  row(name).querySelector<HTMLElement>('[data-work-reach]');

test('a repository shows its contributors, its forks and who uses it', async () => {
  const { container } = await view();
  const indexer = reach(/kijani\/indexer/)!;
  expect(indexer).toHaveTextContent('4 contributors');
  expect(indexer).toHaveTextContent('12 forks');
  const button = within(indexer).getByRole('button', {
    name: 'Used by at least 23 other projects: kijani/indexer',
  });
  expect(button).toHaveAttribute('aria-expanded', 'false');
  expect(within(indexer).queryByRole('list')).toBeNull();
  fireEvent.click(button);
  expect(button).toHaveAttribute('aria-expanded', 'true');
  const links = within(indexer).getAllByRole('link');
  expect(links).toHaveLength(20);
  expect(links[1]).toHaveAttribute(
    'href',
    'https://github.com/ada-tools/dashboard',
  );
  expect(indexer).toHaveTextContent('The 20 with the most stars');
  expect(indexer).toHaveTextContent(
    'Figures by ecosyste.ms of 4 December 2026',
  );
  await expectNoAxeViolations(container);
}, 20_000);

test('a shared repository counts everyone, and a short list is the whole list', async () => {
  await view();
  const shared = reach(/pragma-org\/amaru/)!;
  expect(shared).toHaveTextContent('31 contributors');
  expect(shared).toHaveTextContent('1 fork');
  fireEvent.click(
    within(shared).getByRole('button', { name: /^Used by 1 other project/ }),
  );
  expect(within(shared).getAllByRole('link')).toHaveLength(1);
  expect(shared).not.toHaveTextContent('most stars');
});

test('zero, no package and not read yet are three different answers', async () => {
  await view();
  const zero = reach(/school-node/)!;
  expect(zero).toHaveTextContent('0 contributors');
  expect(zero).toHaveTextContent('0 forks');
  expect(zero).toHaveTextContent('Used by no other project we know of');
  const noPackage = reach(/kijani\/website/)!;
  // It has commits, so nobody is not the answer.
  expect(noPackage).toHaveTextContent('No contributor with a GitHub account');
  expect(noPackage).toHaveTextContent('No package found');
  expect(noPackage).not.toHaveTextContent('Used by');
  // Gone from GitHub: it will not be read again, so nothing is promised.
  expect(reach(/old-explorer/)).toBeNull();
  expect(reach(/new-idea/)).toBeNull();
  for (const node of [zero, noPackage])
    expect(within(node).queryByRole('button')).toBeNull();
});

test('an API from before these figures reads as not read yet', async () => {
  const [first] = work.repositories;
  const { contributors, forks, ...activity } = first.activity!;
  const { usedBy, ...repository } = { ...first, activity };
  const { usedBy: source, ...sources } = work.sources;
  expect([contributors, forks, usedBy, source]).not.toContain(undefined);
  await view({ ...work, repositories: [repository], sources });
  const old = reach(/kijani\/indexer/)!;
  expect(old).toHaveTextContent('Contributors and forks: not read yet');
  expect(old).toHaveTextContent('Used by: not read yet');
  expect(
    section('sources').querySelector('[data-work-source="used-by"]'),
  ).toBeNull();
});

test('the filters count the rows they show, also after choosing a source', async () => {
  await view();
  const options = () =>
    within(screen.getByRole('group', { name: 'Rows to show' })).getAllByRole(
      'button',
    );
  const check = () => {
    for (const { textContent } of options()) {
      fireEvent.click(screen.getByRole('button', { name: textContent! }));
      expect(rows()).toHaveLength(Number(textContent!.match(/\((\d+)\)/)![1]));
    }
  };
  expect(options().map((o) => o.textContent)).toEqual([
    'All (8)',
    'Funded, work linked (3)',
    'Funded, nothing linked (2)',
    'No funding linked (3)',
  ]);
  check();
  // Left on "No funding linked", which no source has: it falls back to all.
  const catalyst = screen.getByRole('button', { name: /^Project Catalyst/ });
  fireEvent.click(catalyst);
  expect(catalyst).toHaveAttribute('aria-pressed', 'true');
  expect(options().map((o) => o.textContent)).toEqual([
    'All (2)',
    'Funded, work linked (1)',
    'Funded, nothing linked (1)',
  ]);
  expect(rows()).toHaveLength(2);
  // The chosen source's award is one of the two shown.
  expect(
    row(/kijani\/indexer/).querySelector('[data-work-award]'),
  ).toHaveAttribute('data-work-award', 'project-catalyst');
  check();
  fireEvent.click(catalyst);
  expect(options()[0]).toHaveTextContent('All (8)');
});

test('source cards keep their own totals and never add them up', async () => {
  await view();
  const cards = section('funding');
  const card = (source: string) =>
    cards.querySelector(`[data-funding-source="${source}"]`)!;
  expect(card('cardano-treasury')).toHaveTextContent('₳ 220,914.00 withdrawn');
  expect(card('project-catalyst')).toHaveTextContent('₳ 150,000.00 received');
  expect(card('project-catalyst')).toHaveTextContent('$40,000 received');
  expect(card('alphagrowth')).toHaveTextContent('Amount not published');
  expect(card('alphagrowth')).not.toHaveTextContent('0');
  expect(card('cardano-builder-dao')).toHaveTextContent(
    '1 award shared with another entity is not in the total',
  );
  expect(cards).not.toHaveTextContent(/total of|370,914/i);
});

test('one missing source is named and the rest still shows', async () => {
  await view();
  const missing = section('funding').querySelector<HTMLElement>(
    '[data-funding-source="intersect-grants"]',
  )!;
  expect(missing).toHaveTextContent('We could not read this source just now.');
  expect(within(missing).queryByRole('button')).toBeNull();
  const from = section('sources');
  const line = (key: string) =>
    from.querySelector(`[data-work-source="${key}"]`)!;
  expect(line('intersect-grants')).toHaveTextContent('Could not be read');
  expect(line('cardano-treasury')).toHaveTextContent(
    'Read on 28 December 2026',
  );
  expect(line('amaru')).toHaveTextContent('figures can be behind');
  expect(line('github')).toHaveTextContent(
    '1 repository has not been read yet',
  );
  expect(line('used-by')).toHaveTextContent('Read on 27 December 2026');
  expect(line('used-by')).toHaveTextContent(
    'The oldest figures are of 4 December 2026',
  );
  expect(line('used-by')).toHaveTextContent(
    '1 repository has not been read yet',
  );
  expect(
    within(line('used-by') as HTMLElement).getByRole('link', {
      name: /ecosyste\.ms/,
    }),
  ).toHaveAttribute('href', 'https://ecosyste.ms');
  expect(line('leaderboard-30')).toHaveTextContent(
    'Figures by cardano.org of 20 December 2026',
  );
  expect(rows()).toHaveLength(8);
});

test('the slider reads out one week, by keyboard and in words', async () => {
  await view();
  const slider = screen.getByRole('slider', { name: 'Week to read out' });
  expect(slider).toHaveAttribute(
    'aria-valuetext',
    'Week of 21 December 2026: 5 commits in 1 of the entity’s own repositories.',
  );
  slider.focus();
  fireEvent.keyDown(slider, { key: 'ArrowLeft' });
  const reading =
    'Week of 14 December 2026: 9 commits in 1 of the entity’s own repositories, 2 versions.';
  expect(slider).toHaveAttribute('aria-valuetext', reading);
  expect(screen.getByText(reading)).toBeVisible();
  expect(row(/kijani\/indexer/)).toHaveTextContent(
    'Chosen week: 9 commits, 2 versions',
  );
  expect(row(/pragma-org\/amaru/)).toHaveTextContent('Chosen week: 90 commits');
});

test('ordering moves the rows', async () => {
  await view();
  fireEvent.click(screen.getByRole('button', { name: 'Most commits' }));
  expect(
    rows()
      .slice(0, 2)
      .map((node) => node.querySelector('a')!.textContent),
  ).toEqual([
    expect.stringContaining('pragma-org/amaru'),
    expect.stringContaining('kijani/website'),
  ]);
  fireEvent.click(screen.getByRole('button', { name: 'Latest commit' }));
  expect(rows()[1].querySelector('a')).toHaveTextContent('kijani/indexer');
});

test('a week that was not read yet never reads as "no commits"', async () => {
  const early = (repository: Work['repositories'][number]) => ({
    ...repository,
    activity: repository.activity && {
      ...repository.activity,
      firstWeek: '2025-12-22',
    },
  });
  await view({
    ...work,
    repositories: work.repositories.map((repository) =>
      repository.shared ? repository : early(repository),
    ),
  });
  expect(screen.getByRole('slider')).toHaveAttribute(
    'aria-valuetext',
    'Week of 21 December 2026: not read yet.',
  );
});

test('a chosen source that can no longer be read lets go of the table', async () => {
  answer(work);
  const client = new QueryClient();
  withMessages(<EntityBodyOfWork profile={kijani} />, client);
  fireEvent.click(await screen.findByRole('button', { name: /^Amaru/ }));
  expect(rows()).toHaveLength(1);
  answer({
    ...work,
    sources: {
      ...work.sources,
      funding: work.sources.funding.map((funding) =>
        funding.source === 'amaru'
          ? { source: 'amaru', availability: 'unavailable' }
          : funding,
      ),
    },
  });
  await act(() => client.refetchQueries());
  // Its card is no button now, so nothing could clear the filter.
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: /^Amaru/ })).toBeNull(),
  );
  expect(rows()).toHaveLength(8);
});

test('a long table shows 15 rows, five on a phone, and moves focus to the first it reveals', async () => {
  const website = work.repositories[3];
  await view({
    ...work,
    repositories: Array.from({ length: 20 }, (_, i) => ({
      ...website,
      name: `kijani/part-${String(i).padStart(2, '0')}`,
    })),
    awardsWithoutWork: [],
  });
  expect(rows()).toHaveLength(15);
  expect(rows()[4]).not.toHaveClass('max-md:hidden');
  expect(rows()[5]).toHaveClass('max-md:hidden');
  fireEvent.click(screen.getByRole('button', { name: 'Show all 20' }));
  expect(rows()).toHaveLength(20);
  expect(rows()[5]).not.toHaveClass('max-md:hidden');
  // The test browser is narrow, as a phone is.
  expect(rows()[5]).toHaveFocus();
  expect(screen.queryByRole('button', { name: 'Show all 20' })).toBeNull();
});

test('an app shows its figures, its trend in words and its awards', async () => {
  await view();
  const use = section('use');
  expect(use).toHaveTextContent('25,800');
  expect(use).toHaveTextContent('No. 7');
  expect(use).toHaveTextContent('214,000');
  expect(use).toHaveTextContent(
    'From 10,400 on 20 January 2026 to 25,800 on 20 December 2026. The highest was 25,800 on 20 December 2026.',
  );
  // The snapshot that did not list the app is a gap in the line, not a drop to zero.
  const path = use.querySelector('[data-work-trend] path')!.getAttribute('d')!;
  expect(path.match(/M/g)).toHaveLength(2);
  expect(use).toHaveTextContent('Pool tooling in Rust');
  expect(use).toHaveTextContent('Also linked to kijani/indexer');
});

test.each([
  ['not_tracked', 'cardano.org has no figures for this app.'],
  ['not_read', 'We have not read the figures of this app yet.'],
])('an app that is %s has no figures, and says why', async (status, text) => {
  await view({
    ...work,
    apps: [
      {
        ...work.apps[0],
        status,
        name: null,
        last30Days: null,
        last365Days: null,
        trend: [],
      },
    ],
  });
  expect(section('use')).toHaveTextContent(text);
  expect(section('use')).toHaveTextContent('kijani-swap');
  expect(section('use').querySelector('dl')).toBeNull();
});

test('an entity without an app gets a note instead', async () => {
  await view({ ...work, apps: [] });
  expect(section('use')).toHaveTextContent(
    'No app of Kijani Labs on the cardano.org leaderboard is on record here.',
  );
  const guides = within(section('use'));
  expect(
    guides.getByRole('link', { name: /list the app on cardano\.org/ }),
  ).toHaveAttribute('href', 'https://cardano.org/docs/get-involved/add-app/');
  expect(
    guides.getByRole('link', { name: /get its transactions counted/ }),
  ).toHaveAttribute(
    'href',
    'https://cardano.org/docs/get-involved/tx-rankings/',
  );
});

test('an entity with an app is not told how to add one', async () => {
  await view(work);
  expect(
    within(section('use')).queryByRole('link', { name: /on cardano\.org/ }),
  ).toBeNull();
});

test('nothing on record is said plainly, and only managers get the way to suggest work', async () => {
  const { container, unmount } = await view(nothing);
  expect(
    screen.getByRole('heading', { level: 2, name: 'Nothing on record yet' }),
  ).toBeVisible();
  expect(screen.queryByRole('table')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Suggest work' })).toBeNull();
  await expectNoAxeViolations(container);
  unmount();
  access.isManager = true;
  await view(nothing);
  expect(screen.getByRole('button', { name: 'Suggest work' })).toBeVisible();
});

test('closing the form gives focus back to the button', async () => {
  access.isManager = true;
  await view();
  const button = screen.getByRole('button', { name: 'Suggest work' });
  button.focus();
  fireEvent.click(button);
  const dialog = await screen.findByRole('dialog');
  fireEvent.keyDown(dialog, { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await waitFor(() => expect(button).toHaveFocus());
});

test('an entity that is a funding group points to its group page and still shows its code', async () => {
  await view({
    ...work,
    groups: [{ slug: 'kijani-fund', name: 'Kijani Fund' }],
    repositories: work.repositories.map((repository) => ({
      ...repository,
      awards: [],
    })),
    awardsWithoutWork: [],
    sources: { ...work.sources, funding: [] },
  });
  expect(
    screen.getByRole('link', { name: 'Go to the group page of Kijani Fund' }),
  ).toBeVisible();
  expect(rows()).toHaveLength(6);
  // Its awards are elsewhere, so nothing here may read as unfunded.
  expect(rows()[0]).toHaveTextContent('awards are on its group page');
  expect(section('work')).not.toHaveTextContent('No funding linked');
});

test('a failed read can be tried again', async () => {
  await view({}, 503);
  expect(screen.getByText('We could not load the body of work')).toBeVisible();
  answer(work);
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await waitFor(() => expect(rows()).toHaveLength(8));
});

test('an unfunded proposal is on Profile and not on this tab', async () => {
  const unfunded = kijani.proposals!.data.find(
    ({ status }) => status.interfaceLabel === 'not-funded',
  )!.title;
  const { container, unmount } = await view();
  expect(container).not.toHaveTextContent(unfunded);
  unmount();
  withMessages(
    <EntityProfile
      slug={kijani.slug}
      result={{ status: 'found', value: kijani }}
      onRetry={() => {}}
    />,
  );
  expect(screen.getByRole('link', { name: unfunded })).toBeVisible();
});
