import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../messages/en.json';
import content from '../../../content/workstreams.en.json';
import groups from '../../../content/groups.json';
import { OngoingWorkstreams } from '@/components/learn/OngoingWorkstreams';
import { externalConfig } from '@/lib/external/config';
import type { Network } from '@/lib/external/types';
import de from '../../../messages/de.json';
import ja from '../../../messages/ja.json';
import sw from '../../../messages/sw.json';
import zh from '../../../messages/zh.json';
import viMessages from '../../../messages/vi.json';
import { parseWorkstreams } from '@/lib/workstreams/schema.mjs';

const network = vi.hoisted(() => ({ value: 'preview' as Network }));
vi.mock('@/constants/urls', () => ({
  get CONFIGURED_NETWORK() {
    return network.value;
  },
}));
beforeEach(() => {
  network.value = 'preview';
});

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
    expect(section).toHaveTextContent(`Compiled on ${data.compiled}`);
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
  it('shows the scope and source of each reviewed release claim', () => {
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <OngoingWorkstreams content={data} carriers={groups} />
      </NextIntlClientProvider>,
    );
    const testnet = screen.getByRole('article', {
      name: 'Ouroboros Leios public testnet',
    });
    expect(within(testnet).getByText('Open')).toBeVisible();
    expect(testnet).toHaveTextContent('Carried by: Input Output');
    expect(testnet).toHaveTextContent(/Musashi Dojo invites public testing/);
    expect(
      within(testnet).getByRole('link', { name: /Musashi Dojo/ }),
    ).toHaveAttribute('href', 'https://www.musashi.network/');

    const guardrails = screen.getByRole('article', {
      name: 'Guardrails for the Leios parameters',
    });
    expect(within(guardrails).getByText('Not found')).toBeVisible();
    expect(guardrails).toHaveTextContent(
      'Carried by: Carrier not yet verified',
    );
    expect(guardrails).toHaveTextContent(
      /Appendix I does not list Leios-specific guardrails/,
    );
    expect(
      within(guardrails).getByRole('link', { name: /Enacted Constitution/ }),
    ).toBeVisible();

    const integrations = screen.getByRole('article', {
      name: 'Cardano Critical Integrations, year 2',
    });
    expect(within(integrations).getByText('Enacted')).toBeVisible();
    expect(integrations).toHaveTextContent(
      'Carried by: Carrier not yet verified',
    );
    expect(integrations).toHaveTextContent(
      /Intersect is named as fund administrator/,
    );
    expect(integrations).toHaveTextContent(/₳23M.*epoch 639/);
    expect(
      within(integrations).getByRole('link', {
        name: /Cardano Critical Integrations V2/,
      }),
    ).toHaveAttribute('href', expect.stringContaining('c05eed09c8'));

    for (const row of [testnet, guardrails, integrations]) {
      expect(row).toHaveTextContent(/Last checked \d{4}-\d{2}-\d{2}$/);
    }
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

const mainnetUrls = [
  externalConfig.govtool.mainnet,
  ...Object.values(externalConfig.explorers).map(
    (explorer) => explorer.hosts.mainnet,
  ),
];
const previewUrls = [
  externalConfig.govtool.preview,
  ...Object.values(externalConfig.explorers).map(
    (explorer) => explorer.hosts.preview,
  ),
];

function renderSource(
  url: string,
  locale = 'en',
  catalog: import('next-intl').AbstractIntlMessages = messages,
) {
  const item = data.sections[0].items[0];
  return render(
    <NextIntlClientProvider locale={locale} messages={catalog}>
      <OngoingWorkstreams
        content={{
          ...data,
          sections: [
            {
              ...data.sections[0],
              items: [
                { ...item, source: [{ url, label: 'Historical action' }] },
              ],
            },
          ],
        }}
        carriers={groups}
      />
    </NextIntlClientProvider>,
  );
}

describe('editorial source network markers', () => {
  it.each(mainnetUrls)(
    'labels %s on Preview visibly and accessibly without rewriting it',
    (host) => {
      const url = `${host}/governance_actions/example#0`;
      renderSource(url);
      const link = screen.getByRole('link', {
        name: /Historical action.*mainnet/i,
      });
      expect(within(link).getByText(/mainnet/i)).toBeVisible();
      expect(link).toHaveAttribute('href', url);
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAttribute('rel', 'noopener noreferrer');
      expect(link).toHaveAccessibleName(/opens in a new tab/);
    },
  );

  it('separates the source label from the marker in text and accessible name', () => {
    renderSource(`${externalConfig.govtool.mainnet}/action`);
    const link = screen.getByRole('link', {
      name: /^Historical action mainnet\b/,
    });
    expect(link.textContent).toMatch(/^Historical action mainnet/);
  });

  it.each(mainnetUrls)('does not label %s on mainnet', (host) => {
    network.value = 'mainnet';
    renderSource(`${host}/example`);
    expect(
      screen.getByRole('link', { name: /Historical action/ }),
    ).not.toHaveAccessibleName(/mainnet/i);
    expect(screen.queryByText(/mainnet/i)).not.toBeInTheDocument();
  });

  it.each(['preview', 'mainnet'] as const)(
    'does not label Preview hosts on %s',
    (value) => {
      network.value = value;
      previewUrls.forEach((url, i) => {
        const { unmount } = renderSource(`${url}/example${i}`);
        expect(
          screen.getByRole('link', { name: /Historical action/ }),
        ).not.toHaveAccessibleName(/mainnet/i);
        expect(screen.queryByText(/mainnet/i)).not.toBeInTheDocument();
        unmount();
      });
    },
  );

  it.each([
    'https://github.com/gov.tools/example',
    'https://gov.tools.example.com/action',
    'https://notgov.tools/action',
    'https://gov.tools@example.com/action',
    'https://example.com/?next=https://gov.tools',
    '/gov.tools/action',
    'not a URL',
  ])('does not mistake %s for a configured mainnet hostname', (url) => {
    renderSource(url);
    expect(screen.queryByText(/mainnet/i)).not.toBeInTheDocument();
  });

  it('uses parsed, case-insensitive hostnames', () => {
    renderSource('https://GOV.TOOLS:443/action');
    expect(
      screen.getByRole('link', { name: /Historical action.*mainnet/i }),
    ).toBeVisible();
  });

  it('derives the host list from configuration', () => {
    const original = externalConfig.govtool.mainnet;
    try {
      externalConfig.govtool.mainnet = 'https://new-mainnet.example';
      renderSource('https://new-mainnet.example/action');
      expect(
        screen.getByRole('link', { name: /Historical action.*mainnet/i }),
      ).toBeVisible();
    } finally {
      externalConfig.govtool.mainnet = original;
    }
  });

  it.each([
    ['en', messages, 'mainnet'],
    ['de', de, 'Hauptnetz'],
    ['ja', ja, 'メインネット'],
    ['sw', sw, 'mtandao mkuu'],
    ['zh', zh, '主网'],
    ['vi', viMessages, 'mạng chính'],
  ] as const)(
    'includes the %s marker in the visible and accessible link text, in its language',
    (locale, catalog, marker) => {
      renderSource(externalConfig.govtool.mainnet, locale, catalog);
      const link = screen.getByRole('link', {
        name: new RegExp(`Historical action.*${marker}`),
      });
      expect(within(link).getByText(marker)).toBeVisible();
      expect(within(link).getByText(marker).closest('[lang]')).toHaveAttribute(
        'lang',
        locale,
      );
    },
  );
});
