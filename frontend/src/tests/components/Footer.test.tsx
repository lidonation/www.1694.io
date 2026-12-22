import {
  render,
  screen,
  within,
  cleanup,
  fireEvent,
  waitFor,
} from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, expect, test, vi } from 'vitest';
import type { FooterContributions } from '@/components/layout/footerContributions';
import Footer from '@/components/atoms/Footer';
import * as config from '@/components/layout/footer';
import { expectNoAxeViolations } from './ui/helpers';
import en from '../../../messages/en.json';
import de from '../../../messages/de.json';
import ja from '../../../messages/ja.json';
import sw from '../../../messages/sw.json';
import viMessages from '../../../messages/vi.json';
import zh from '../../../messages/zh.json';

const flags = vi.hoisted(() => ({ notes: false }));
vi.mock('@/components/layout/footer', async (original) => ({
  ...(await original<object>()),
  get NOTES_FOOTER_ENABLED() {
    return flags.notes;
  },
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  usePathname: () => '/en',
  useRouter: () => ({ prefetch: vi.fn() }),
}));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  flags.notes = false;
});
const translations = { en, de, ja, sw, vi: viMessages, zh };
function view(
  locale: keyof typeof translations = 'en',
  contributions?: FooterContributions,
) {
  return render(
    <NextIntlClientProvider
      locale={locale}
      messages={translations[locale]}
      timeZone="UTC"
    >
      <Footer contributions={contributions} />
    </NextIntlClientProvider>,
  );
}

const contributionCards = {
  translations: {
    headline: { label: 'Supported languages', state: 'available', value: '6' },
    groups: [
      {
        label: 'Approved reviewers',
        metrics: [
          { label: 'German', state: 'unavailable' },
          { label: 'Japanese', state: 'available', value: '0' },
        ],
      },
    ],
    dialog: <p>Signup fixture</p>,
  },
  sponsorship: {
    headline: {
      label: 'Current balance · Preview',
      state: 'available',
      value: '12.345678 ADA',
    },
    dialog: <p>Donation fixture</p>,
  },
  feedback: {
    headline: { label: 'Submissions', state: 'available', value: '25' },
    dialog: <p>Feedback fixture</p>,
  },
} satisfies FooterContributions;

const actions = [
  'Sign up to verify AI translations',
  'Donate to 1694.io',
  'Report an issue or request a feature',
];

test('adds no contribution UI until an action is wired, then adds only that card', () => {
  const { unmount } = view();
  expect(
    screen.queryByRole('heading', { name: 'Get involved' }),
  ).not.toBeInTheDocument();
  unmount();
  view('en', { feedback: contributionCards.feedback });
  const row = within(screen.getByRole('region', { name: 'Get involved' }));
  expect(row.getAllByRole('button')).toEqual([
    row.getByRole('button', { name: actions[2] }),
  ]);
});

test.each(['translations', 'sponsorship', 'feedback'] as const)(
  'keeps remaining metrics and all actions available when %s fails',
  (failed) => {
    const headline = contributionCards[failed].headline;
    view('en', {
      ...contributionCards,
      [failed]: {
        ...contributionCards[failed],
        headline: { label: headline.label, state: 'unavailable' },
      },
    });
    const row = within(screen.getByRole('region', { name: 'Get involved' }));
    expect(
      row.getAllByRole('button').map((button) => button.textContent),
    ).toEqual(actions);
    expect(row.queryByText(headline.value)).not.toBeInTheDocument();
    expect(row.getAllByText('Unavailable')).toHaveLength(2);
    expect(row.getByText('0')).toBeVisible();
    for (const [key, card] of Object.entries(contributionCards)) {
      if (key !== failed)
        expect(row.getByText(card.headline.value)).toBeVisible();
    }
  },
);

test('offers retry for an undated stale metric without hiding confirmed zero', () => {
  view('en', {
    feedback: {
      ...contributionCards.feedback,
      groups: [
        {
          label: 'Status',
          metrics: [
            {
              label: 'Open',
              state: 'stale',
              observedAt: 'invalid',
              value: '19',
            },
            { label: 'Closed', state: 'available', value: '0' },
          ],
        },
      ],
      onRefresh: vi.fn(),
    },
  });
  expect(screen.queryByText('19')).not.toBeInTheDocument();
  expect(screen.getByText('Unavailable')).toBeVisible();
  expect(screen.getByText('0')).toBeVisible();
  expect(
    screen.getByRole('button', { name: 'Retry: Community feedback' }),
  ).toBeEnabled();
});

test.each(['available', 'stale'] as const)(
  'shows one check time for the %s feedback snapshot',
  (state) => {
    const observedAt = '2026-12-16T15:23:00.000Z';
    const metric = { state, value: '0', observedAt };
    view('en', {
      feedback: {
        ...contributionCards.feedback,
        headline: { label: 'Submissions', ...metric },
        groups: [
          {
            label: 'By status',
            metrics: ['Open', 'Closed'].map((label) => ({ label, ...metric })),
          },
          {
            label: 'By type',
            metrics: ['Bug reports', 'Feature requests'].map((label) => ({
              label,
              ...metric,
            })),
          },
        ],
        onRefresh: vi.fn(),
      },
    });
    const timestamp = screen.getByText(/Last checked Dec 16, 2026/);
    expect(timestamp).toHaveAttribute('datetime', observedAt);
    expect(timestamp.textContent?.startsWith('Out of date')).toBe(
      state === 'stale',
    );
    expect(screen.getAllByText('0')).toHaveLength(5);
    expect(timestamp.parentElement?.parentElement).toContainElement(
      screen.getByRole('button', { name: 'Refresh: Community feedback' }),
    );
  },
);

test.each(['2026-12-16T15:19:00.000Z', '2026-12-16T15:21:00.000Z'])(
  'shares the sponsorship totals timestamp but keeps the balance check at %s separate',
  (balanceTime) => {
    const totalsTime = '2026-12-16T15:21:00.000Z';
    view('en', {
      sponsorship: {
        ...contributionCards.sponsorship,
        headline: {
          ...contributionCards.sponsorship.headline,
          observedAt: balanceTime,
        },
        groups: [
          {
            label: 'All time',
            metrics: [
              {
                label: 'Free transactions sponsored',
                state: 'available',
                value: '0',
                observedAt: totalsTime,
              },
              {
                label: 'Fees covered',
                state: 'available',
                value: '0 ADA',
                observedAt: totalsTime,
              },
            ],
          },
        ],
      },
    });
    const times = screen.getAllByText(/Last checked/);
    expect(times).toHaveLength(2);
    expect(times[0].closest('dd')).not.toBeNull();
    expect(times[1].closest('dd')).toBeNull();
    expect(times.map((time) => time.getAttribute('datetime'))).toEqual([
      balanceTime,
      totalsTime,
    ]);
  },
);

test('keeps separate check times for current feedback from different snapshots', () => {
  const earlier = '2026-12-16T15:19:00.000Z';
  const later = '2026-12-16T15:21:00.000Z';
  const metric = { state: 'available', value: '1' } as const;
  view('en', {
    feedback: {
      ...contributionCards.feedback,
      headline: { label: 'Submissions', ...metric, observedAt: later },
      groups: [
        {
          label: 'By status',
          metrics: [{ label: 'Open', ...metric, observedAt: earlier }],
        },
      ],
    },
  });
  expect(
    screen
      .getAllByText(/Last checked/)
      .map((time) => time.getAttribute('datetime')),
  ).toEqual([later, earlier]);
});

test('keeps individual check times when the breakdown has mixed freshness', () => {
  const observedAt = '2026-12-16T15:21:00.000Z';
  view('en', {
    sponsorship: {
      ...contributionCards.sponsorship,
      groups: [
        {
          label: 'All time',
          metrics: [
            {
              label: 'Free transactions sponsored',
              state: 'available',
              value: '0',
              observedAt,
            },
            {
              label: 'Fees covered',
              state: 'stale',
              value: '0 ADA',
              observedAt,
            },
          ],
        },
      ],
    },
  });
  expect(screen.getByText('0').querySelector('time')).toHaveTextContent(
    /^Last checked/,
  );
  expect(screen.getByText('0 ADA').querySelector('time')).toHaveTextContent(
    /^Out of date/,
  );
});

test('contains refresh failures and permits a second attempt without disabling the action', async () => {
  const refresh = vi
    .fn()
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(undefined);
  view('en', {
    feedback: { ...contributionCards.feedback, onRefresh: refresh },
  });
  const button = screen.getByRole('button', {
    name: 'Refresh: Community feedback',
  });
  fireEvent.click(button);
  fireEvent.click(button);
  expect(refresh).toHaveBeenCalledOnce();
  expect(
    await screen.findByText('Refresh failed. Please try again.'),
  ).toBeVisible();
  expect(screen.getByRole('button', { name: actions[2] })).toBeEnabled();
  fireEvent.click(
    screen.getByRole('button', { name: 'Retry: Community feedback' }),
  );
  await waitFor(() =>
    expect(button).toHaveTextContent('Refresh: Community feedback'),
  );
  expect(refresh).toHaveBeenCalledTimes(2);
});

test('shows a stale balance with its check time and retries only the affected source', () => {
  const refreshWallet = vi.fn();
  const refreshFeedback = vi.fn();
  view('en', {
    sponsorship: {
      ...contributionCards.sponsorship,
      headline: {
        label: 'Current balance · Preview',
        state: 'stale',
        value: '12.345678 ADA',
        observedAt: '2026-12-15T09:00:00Z',
      },
      groups: [
        {
          label: 'All time',
          metrics: [{ label: 'Fees covered', state: 'unavailable' }],
        },
      ],
      onRefresh: refreshWallet,
    },
    feedback: { ...contributionCards.feedback, onRefresh: refreshFeedback },
  });
  expect(screen.getByText('12.345678 ADA')).toBeVisible();
  expect(
    screen.getByText(/Out of date · Last checked Dec 15, 2026/),
  ).toBeVisible();
  fireEvent.click(
    screen.getByRole('button', { name: 'Retry: Sponsorship wallet' }),
  );
  expect(refreshWallet).toHaveBeenCalledOnce();
  expect(refreshFeedback).not.toHaveBeenCalled();
  expect(
    screen.getByRole('button', { name: 'Donate to 1694.io' }),
  ).toBeEnabled();
});

test('opens and dismisses all three actions in reading order with focus returned', async () => {
  view('en', contributionCards);
  expect(screen.getAllByRole('contentinfo')).toHaveLength(1);
  const footer = screen.getByRole('contentinfo');
  const row = within(footer).getByRole('region', { name: 'Get involved' });
  const triggers = within(row).getAllByRole('button');
  expect(triggers.map((trigger) => trigger.textContent)).toEqual(actions);
  for (const [index, trigger] of triggers.entries()) {
    trigger.focus();
    fireEvent.click(trigger);
    expect(
      await screen.findByRole('dialog', { name: actions[index] }),
    ).toBeVisible();
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
    await waitFor(() => expect(trigger).toHaveFocus());
  }
  expect(row.nextElementSibling).toHaveTextContent(
    'An independent public record. Not affiliated with GovTool.',
  );
  await expectNoAxeViolations(footer);
});

test('uses the stacked white logo, site line and exact independent-record wording', () => {
  view();
  expect(screen.getByRole('contentinfo')).toHaveAttribute('data-theme', 'dark');
  const logo = screen.getByRole('img', { name: '1694.io' });
  expect(logo).toHaveAttribute('viewBox', '0 0 325.64 338.092');
  expect(logo.parentElement).toHaveAttribute('data-theme', 'dark');
  expect(logo.parentElement?.style.getPropertyValue('--accent')).toBe(
    '#FFFFFF',
  );
  expect(
    screen.getByText('Cardano Voltaire Governance & Treasury Explorer'),
  ).toBeVisible();
  expect(
    screen.getByText(
      'An independent public record. Not affiliated with GovTool.',
    ),
  ).toBeVisible();
});

test('Explore has the decided order, destinations and distinct proposal labels', () => {
  view();
  const explore = within(screen.getByRole('navigation', { name: 'Explore' }));
  expect(explore.getAllByRole('link').map((a) => a.textContent)).toEqual([
    'DReps',
    'Off-chain proposals',
    'On-chain actions',
    'Surveys & Polls',
    'Analytics',
    'Pulse',
    'About DReps',
    'CIP-1694',
    'MBOs & Groups',
    'Cardano Entities',
    'Sitemap',
  ]);
  const expected = config.footerExploreLinks.filter(
    ({ key }) => key !== 'notes',
  );
  expect(
    explore.getAllByRole('link').map((a) => a.getAttribute('href')),
  ).toEqual(expected.map(({ href }) => `/en${href}`));
  for (const [name, href] of [
    ['Off-chain proposals', '/cardano-governance-proposals'],
    ['On-chain actions', '/cardano-governance-actions'],
    ['Surveys & Polls', '/cardano-governance-surveys'],
    ['MBOs & Groups', '/cardano-mbos-groups'],
    ['Cardano Entities', '/cardano-treasury-funded-entities'],
  ])
    expect(explore.getByRole('link', { name })).toHaveAttribute(
      'href',
      `/en${href}`,
    );
  expect(
    screen.queryByRole('link', { name: 'Proposals' }),
  ).not.toBeInTheDocument();
  expect(document.querySelector('a[href$="/proposals"]')).toBeNull();
});

test.each(Object.keys(translations) as Array<keyof typeof translations>)(
  '%s messages label every group and localize internal links in both Notes states',
  (locale) => {
    for (const enabled of [false, true]) {
      flags.notes = enabled;
      view(locale);
      const messages = translations[locale].footer;
      for (const key of ['explore', 'elsewhere', 'project'] as const)
        expect(
          screen.getByRole('navigation', { name: messages[key] }),
        ).toBeInTheDocument();
      const links = within(
        screen.getByRole('navigation', { name: messages.explore }),
      ).getAllByRole('link');
      const expected = config.footerExploreLinks.filter(
        ({ key }) => key !== 'notes' || enabled,
      );
      expect(links.map((link) => link.textContent)).toEqual(
        expected.map(({ key }) => messages[key]),
      );
      expect(links.map((link) => link.getAttribute('href'))).toEqual(
        expected.map(({ href }) => `/${locale}${href}`),
      );
      expect(screen.getByText(messages.siteLine)).toBeVisible();
      expect(screen.getByText(messages.independence)).toBeVisible();
      cleanup();
    }
  },
);

test('all external destinations use safe new tabs and a decorative arrow', () => {
  view();
  expect(screen.getByRole('link', { name: 'GovTool' })).toHaveAttribute(
    'href',
    'https://preview.gov.tools/',
  );
  const external = screen
    .getAllByRole('link')
    .filter((a) => a.getAttribute('target') === '_blank');
  expect(external).toHaveLength(6);
  for (const a of external) {
    expect(a).toHaveAttribute('rel', 'noopener noreferrer');
    expect(a.querySelector('[aria-hidden="true"]')).toHaveTextContent('↗');
    expect(a.getAttribute('href')).toMatch(/^https:\/\//);
  }
  for (const a of screen.getAllByRole('link'))
    expect(a.getAttribute('href')).not.toMatch(/^(#|$)/);
});

test('GovTool links to the configured network host', () => {
  view();
  expect(screen.getByRole('link', { name: 'GovTool' })).toHaveAttribute(
    'href',
    'https://preview.gov.tools/',
  );
});

test('footer navigation has no automated accessibility violations', async () => {
  const { container } = view();
  await expectNoAxeViolations(container);
});

test('Cardano Entities uses the treasury-funded address', () => {
  view();
  expect(
    screen.getByRole('link', { name: 'Cardano Entities' }),
  ).toHaveAttribute('href', '/en/cardano-treasury-funded-entities');
});
