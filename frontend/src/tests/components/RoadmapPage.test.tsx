import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, expect, test, vi } from 'vitest';
import { RoadmapPage } from '@/components/roadmap/RoadmapPage';
import { expectNoAxeViolations } from './ui/helpers';
import messages from '../../../messages/en.json';

vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  usePathname: () => '/en/roadmap',
  useRouter: () => ({ prefetch: vi.fn() }),
}));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const at = (path: string) =>
  `https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/${path}`;
// One item per period, each on the last day its period includes.
const days = [
  '2026-12-17',
  '2026-12-10',
  '2026-11-24',
  '2026-09-25',
  '2026-01-05',
];
const page = {
  changes: [
    ...days.map((on, index) => ({
      kind: 'new',
      title: `Feature ${index}`,
      url: at(`merge_requests/${index + 1}`),
      on,
    })),
    {
      kind: 'fixed',
      title: 'Show DRep pictures',
      url: at('merge_requests/9'),
      on: '2026-12-22',
    },
  ],
  work: [
    ...Array.from({ length: 11 }, (_, index) => ({
      title: `Planned task ${index}`,
      url: at(`work_items/${index + 1}`),
      status: 'planned',
    })),
    {
      title: 'Redraw the epoch chart',
      url: at('work_items/40'),
      status: 'review',
    },
    {
      title: 'Search old epochs',
      url: at('work_items/41'),
      status: 'progress',
    },
  ],
  issues: [
    { openedOn: '2026-12-20', closedOn: '2026-12-22' },
    { openedOn: '2026-12-01', closedOn: '2026-12-09' },
    { openedOn: '2026-01-01', closedOn: null },
  ],
  milestones: [{ title: 'v3', url: at('milestones/3'), open: 1, closed: 3 }],
  releases: [
    { name: 'v2.48.0', url: at('releases/v2.48.0'), on: '2026-12-23' },
  ],
  checks: [
    { passed: true, url: at('pipelines/2'), on: '2026-12-23' },
    { passed: false, url: at('pipelines/1'), on: '2026-12-01' },
  ],
};
const empty = {
  changes: [],
  work: [],
  issues: [],
  milestones: [],
  releases: [],
  checks: [],
};

function view(answer: () => Response) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => answer()),
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider messages={messages} locale="en" timeZone="UTC">
        <main>
          <RoadmapPage />
        </main>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}
const loaded = (data: object) => () =>
  Response.json({ refreshedAt: '2026-12-23T10:00:00.000Z', data });
const figure = (name: string) =>
  screen.getAllByText(name).find((node) => node.tagName === 'DT')!
    .parentElement;
const region = (title: string) =>
  within(
    screen.getByRole('heading', { level: 2, name: title }).closest('section')!,
  );

test('opens on 90 days and recounts for every period', async () => {
  view(loaded(page));
  const chosen = await screen.findByRole('button', { name: '90 days' });
  expect(chosen).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByText(/v2\.48\.0/, { selector: 'p a' })).toBeVisible();
  for (const [period, news, closed] of [
    ['90 days', 4, '2Half were closed within 2 days'],
    ['7 days', 1, '1Half were closed within 2 days'],
    ['14 days', 2, '1Half were closed within 2 days'],
    ['30 days', 3, '2Half were closed within 2 days'],
    ['All time', 5, '2Half were closed within 2 days'],
  ] as const) {
    fireEvent.click(screen.getByRole('button', { name: period }));
    expect(figure('New features and improvements')).toHaveTextContent(
      `improvements${news}`,
    );
    expect(figure('Requests and tasks closed')).toHaveTextContent(closed);
    expect(
      region("What's new").getByRole('button', { name: `New ${news}` }),
    ).toBeVisible();
    const pace = region('Pace').getAllByRole('row').slice(1);
    const total = pace.reduce(
      (sum, row) =>
        sum + Number(within(row).getAllByRole('cell')[0].textContent),
      0,
    );
    expect(total).toBe(news);
  }
});

test('switches between new and fixed, marking titles as English', async () => {
  view(loaded(page));
  fireEvent.click(await screen.findByRole('button', { name: 'Fixed 1' }));
  const news = region("What's new");
  expect(news.getByText('Show DRep pictures')).toHaveAttribute('lang', 'en');
  expect(news.queryByText('Feature 0')).not.toBeInTheDocument();
  await expectNoAxeViolations(document.body);
});

test('searches and filters open work, and says when nothing matches', async () => {
  view(loaded(page));
  await screen.findByText(
    '13 open right now. Search to see if yours is already here.',
  );
  const work = region("What we're working on");
  expect(work.getAllByRole('link')).toHaveLength(10);
  fireEvent.click(work.getByRole('button', { name: 'Show more' }));
  expect(work.getAllByRole('link')).toHaveLength(13);
  expect(work.getAllByRole('link')[10]).toHaveFocus();
  const search = work.getByRole('searchbox', { name: 'Search open work' });
  fireEvent.change(search, { target: { value: 'EPOCH chart' } });
  expect(work.getByRole('status')).toHaveTextContent('1 result');
  expect(work.getByRole('link')).toHaveTextContent('Redraw the epoch chart');
  fireEvent.click(work.getByRole('button', { name: 'Planned' }));
  expect(
    work.getByText('No open work matches. You can report it to us.'),
  ).toBeVisible();
});

test('shows milestones and release checks for the period', async () => {
  view(loaded(page));
  expect(await screen.findByText('3 of 4 done')).toBeVisible();
  expect(
    screen.getByText('1 of 2 automated checks passed before release.'),
  ).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: '7 days' }));
  expect(
    screen.getByText('1 of 1 automated checks passed before release.'),
  ).toBeVisible();
});

test('has empty states', async () => {
  view(loaded(empty));
  expect(
    await screen.findByText('Nothing finished in this period.'),
  ).toBeVisible();
  for (const text of [
    'No open milestones right now.',
    'No checks finished in this period.',
  ])
    expect(screen.getByText(text)).toBeVisible();
});

test('keeps the report button when figures are unavailable, and can retry', async () => {
  let ready = false;
  view(() => (ready ? loaded(page)() : new Response(null, { status: 503 })));
  expect(
    await screen.findByText('Project figures are not available'),
  ).toBeVisible();
  expect(
    screen.getByRole('button', { name: 'Report a bug or request a feature' }),
  ).toBeEnabled();
  ready = true;
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByRole('button', { name: '90 days' })).toBeVisible();
});

test('stacks the cards in two independent columns', async () => {
  view(loaded(page));
  await screen.findByRole('button', { name: '90 days' });
  const column = (title: string) =>
    screen.getByRole('heading', { level: 2, name: title }).closest('section')!
      .parentElement;
  const [left, right] = [
    column(messages.roadmapPage.pace),
    column(messages.roadmapPage.flow),
  ];
  expect(left).not.toBe(right);
  expect(column(messages.roadmapPage.whatsNew)).toBe(left);
  expect(column(messages.roadmapPage.milestones)).toBe(left);
  expect(column(messages.roadmapPage.checks)).toBe(right);
  expect(column(messages.roadmapPage.latestReleases)).toBe(right);
});
