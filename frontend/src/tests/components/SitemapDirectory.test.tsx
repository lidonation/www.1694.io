import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { footerExternalUrls } from '@/components/layout/footer';
import { IntlProvider } from '@/components/providers/IntlProvider';
import { sitemapGroups } from '@/components/sitemap/links';
import { SitemapDirectory } from '@/components/sitemap/SitemapDirectory';
import { isBarePagePath } from '@/i18n/bareRoutes';
import english from '../../../messages/en.json';
import vietnamese from '../../../messages/vi.json';

const view = (locale: 'en' | 'vi' = 'en', messages: object = english) =>
  render(
    <IntlProvider locale={locale} messages={messages}>
      <SitemapDirectory />
    </IntlProvider>,
  );
const search = (value: string) =>
  fireEvent.change(screen.getByRole('searchbox'), { target: { value } });
const link = (name: string) => screen.queryByRole('link', { name });

test('every internal address is a real page', () => {
  const internal = sitemapGroups({ ...footerExternalUrls, govtool: '' })
    .flatMap((group) => group.links)
    .flatMap((item) => [item, ...(item.children ?? [])])
    .map((item) => item.href)
    .filter((href) => href.startsWith('/'));
  expect(internal.length).toBeGreaterThan(20);
  expect(internal.filter((href) => !isBarePagePath(href))).toEqual([]);
  // Without a DRep ID the claim form only shows an error.
  expect(internal).not.toContain('/dreps/workflow/profile/new');
});

test('search filters links, reports the count and restores on clear', () => {
  view();
  search('delegation');
  expect(link('Delegation')).toHaveAttribute(
    'href',
    '/en/analytics/delegation',
  );
  expect(link('CIP-1694')).not.toBeInTheDocument();
  expect(
    screen.queryByRole('heading', { name: 'Learn' }),
  ).not.toBeInTheDocument();
  expect(screen.getByText(/links? found/)).toBeInTheDocument();
  search('zzz');
  expect(screen.getByText(english.sitemapPage.none)).toBeInTheDocument();
  expect(screen.queryAllByRole('link')).toHaveLength(0);
  search('');
  expect(link('CIP-1694')).toBeInTheDocument();
});

test('a group name keeps the whole group, including sub-pages', () => {
  view();
  search('analytics');
  expect(link('Overview')).toBeInTheDocument();
  expect(link('Voting bodies')).toBeInTheDocument();
});

test('claiming a profile starts at the directory', () => {
  view();
  expect(link(english.sitemapPage.links.claimProfile)).toHaveAttribute(
    'href',
    '/en/dreps/list',
  );
});

test('decomposed input finds composed Vietnamese text', () => {
  view('vi', vietnamese);
  const name = vietnamese.sitemapPage.links.constitution;
  search(name.normalize('NFD'));
  expect(link(name)).toBeInTheDocument();
});
