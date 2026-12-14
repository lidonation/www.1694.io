import { render, screen, within, cleanup } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, expect, test, vi } from 'vitest';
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
function view(locale: keyof typeof translations = 'en') {
  return render(
    <NextIntlClientProvider locale={locale} messages={translations[locale]}>
      <Footer />
    </NextIntlClientProvider>,
  );
}

test('uses the stacked dark logo, site line and exact independent-record wording', () => {
  view();
  expect(screen.getByRole('contentinfo')).toHaveAttribute('data-theme', 'dark');
  const logo = screen.getByRole('img', { name: '1694.io' });
  expect(logo).toHaveAttribute('viewBox', '0 0 325.64 338.092');
  expect(logo.parentElement).toHaveAttribute('data-theme', 'dark');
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
    'Surveys',
    'Analytics',
    'Pulse',
    'About DReps',
    'CIP-1694',
    'MBOs & Groups',
    'Cardano Entities',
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
    ['Surveys', '/cardano-governance-surveys'],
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
