import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../messages/en.json';
import content from '../../../content/workstreams.en.json';
import groups from '../../../content/groups.json';
import { OngoingWorkstreams } from '@/components/learn/OngoingWorkstreams';
import { parseWorkstreams } from '@/lib/workstreams/schema.mjs';

const data = parseWorkstreams(content, groups);
describe('ongoing workstreams', () => {
  it('renders file order, sources, dates, carrier provenance and the constitution link in English in any locale', () => {
    const { container } = render(
      <NextIntlClientProvider locale="ja" messages={messages}>
        <OngoingWorkstreams content={data} carriers={groups} />
      </NextIntlClientProvider>,
    );
    const section = screen.getByRole('region', { name: 'Ongoing workstreams' });
    expect(section).toHaveAttribute('lang', 'en');
    expect(
      within(section)
        .getAllByRole('heading', { level: 3 })
        .map((h) => h.textContent),
    ).toEqual(data.sections.map((s) => s.heading));
    expect(
      within(section)
        .getAllByRole('heading', { level: 4 })
        .map((h) => h.textContent),
    ).toEqual(data.sections.flatMap((s) => s.items.map((i) => i.workstream)));
    expect(section).toHaveTextContent('Compiled on 2026-11-27');
    expect(section).toHaveTextContent('shown in its original language');
    expect(
      screen.getByRole('link', { name: 'Read the constitution' }),
    ).toHaveAttribute('href', '/ja/learn/cardano-governance-constitution');
    const amaru = screen.getByRole('article', {
      name: 'Amaru node development, 2026',
    });
    expect(within(amaru).getByText('Amaru')).not.toHaveAttribute('href');
    expect(amaru).toHaveTextContent('A project of: PRAGMA');
    expect(
      within(amaru).getByRole('link', {
        name: /Amaru Treasury Withdrawal 2026/,
      }),
    ).toHaveAttribute('href', expect.stringContaining('2f2fc253'));
    expect(container.querySelectorAll('time')).toHaveLength(43);
  });
  it('takes group names and available directory links from the registry, while independent carrier names stay plain text', () => {
    const carriers = groups.map((group) =>
      group.slug === 'amaru'
        ? {
            ...group,
            name: 'Amaru from the canonical record',
            page: '/cardano-mbos-groups/amaru',
            logo: '/images/amaru.svg',
          }
        : group,
    );
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <OngoingWorkstreams content={data} carriers={carriers} />
      </NextIntlClientProvider>,
    );
    expect(
      screen
        .getByRole('article', { name: 'Amaru node development, 2026' })
        .querySelector('img'),
    ).toHaveAttribute('alt', '');
    expect(
      screen.getByRole('link', { name: 'Amaru from the canonical record' }),
    ).toHaveAttribute('href', '/en/cardano-mbos-groups/amaru');
    expect(
      screen
        .getAllByText('Input Output Research')
        .every((name) => name.tagName === 'SPAN'),
    ).toBe(true);
  });
});
