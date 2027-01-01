import { fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { CatalystProposalsPanel } from '@/components/catalyst/CatalystProposalsPanel';
import { CatalystSummaryStrip } from '@/components/catalyst/CatalystSummaryStrip';
import {
  catalystProposalsSchema,
  filterCatalystProposals,
  linksCatalyst,
  type CatalystProposals,
} from '@/lib/catalystProposals';
import de from '../../../../messages/de.json';
import en from '../../../../messages/en.json';
import ja from '../../../../messages/ja.json';
import sw from '../../../../messages/sw.json';
import viet from '../../../../messages/vi.json';
import zh from '../../../../messages/zh.json';
import { expectNoAxeViolations } from '../ui/helpers';

const proposal = (
  id: string,
  overrides: Partial<CatalystProposals['proposals'][number]> = {},
): CatalystProposals['proposals'][number] => ({
  id,
  title: `Proposal ${id}`,
  fund: 'Fund 13',
  campaign: 'F13: Cardano Open: Developers',
  fundingStatus: 'funded',
  completion: 'completed',
  paused: false,
  currency: 'ADA',
  amount: 148950,
  paid: null,
  url: `https://www.catalystexplorer.com/en/proposals/${id}`,
  ...overrides,
});

const body: CatalystProposals = {
  groups: [
    {
      slug: 'txpipe',
      url: 'https://www.catalystexplorer.com/en/groups/txpipe/proposals',
    },
  ],
  summary: {
    total: 4,
    funded: 3,
    notFunded: 1,
    completed: 1,
    open: 1,
    didNotFinish: 1,
    funding: [],
  },
  proposals: [
    proposal('done'),
    proposal('running', { completion: 'open', fund: 'Fund 14' }),
    proposal('stopped', {
      completion: 'did-not-finish',
      paused: true,
      currency: 'USD',
      amount: 92000,
      paid: 55200.4,
    }),
    proposal('declined', {
      fundingStatus: 'over_budget',
      completion: 'not-started',
      amount: 20000,
    }),
  ],
  readAt: '2026-12-17T20:00:00.000Z',
};

function respond(status: number, json: unknown = body) {
  const fetchMock = vi.fn((..._args: unknown[]) =>
    Promise.resolve(
      new Response(JSON.stringify(json), {
        status,
        headers: { 'Content-Type': 'application/json' },
      }),
    ),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function view(ui: ReactNode) {
  return render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        {ui}
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

afterEach(() => vi.unstubAllGlobals());

describe('CatalystProposalsPanel', () => {
  test('shows fund, campaign, title, funding status, completion and amount, each opening Catalyst Explorer in a new tab', async () => {
    const fetchMock = respond(200);
    const { container } = view(
      <CatalystProposalsPanel slug="txpipe" name="TxPipe" />,
    );
    const region = await screen.findByRole('region', {
      name: 'Project Catalyst proposals by TxPipe',
    });
    expect(String(fetchMock.mock.calls[0][0])).toMatch(
      /\/entities\/txpipe\/catalyst-proposals$/,
    );
    const tile = within(region).getByRole('link', {
      name: /Proposal done/,
    });
    expect(tile).toHaveAttribute(
      'href',
      'https://www.catalystexplorer.com/en/proposals/done',
    );
    expect(tile).toHaveAttribute('target', '_blank');
    expect(tile).toHaveAttribute('rel', 'noopener noreferrer');
    expect(tile).toHaveTextContent('Fund 13 · Cardano Open: Developers');
    expect(tile).toHaveTextContent('Completion');
    expect(tile).toHaveTextContent('Completed');
    expect(tile).toHaveTextContent('Funded');
    expect(tile).toHaveTextContent('₳ 148,950');
    expect(tile).toHaveTextContent('awarded');
    expect(tile).toHaveTextContent('opens in a new tab');

    const stopped = within(region).getByRole('link', {
      name: /Proposal stopped/,
    });
    expect(stopped).toHaveTextContent('Did not finish · paused');
    expect(stopped).toHaveTextContent('$55,200');
    // A rounded amount must not add a tab stop inside the link.
    expect(stopped.querySelector('[tabindex]')).toBeNull();
    expect(stopped).toHaveTextContent('paid of $92,000');
    const declined = within(region).getByRole('link', {
      name: /Proposal declined/,
    });
    expect(declined).toHaveTextContent('Not started');
    expect(declined).toHaveTextContent('Over budget');
    expect(declined).toHaveTextContent('requested');

    expect(
      within(region).getByRole('link', { name: /View group/ }),
    ).toHaveAttribute('href', body.groups[0].url);
    await expectNoAxeViolations(container);
  });

  test('filters by completion and funding with one radio-like control', async () => {
    respond(200);
    view(<CatalystProposalsPanel slug="txpipe" name="TxPipe" />);
    const filters = await screen.findByRole('radiogroup', {
      name: 'Show proposals',
    });
    const names = within(filters)
      .getAllByRole('radio')
      .map((r) => r.textContent);
    expect(names).toEqual([
      'All 4',
      'Completed 1',
      'Open 1',
      'Did not finish 1',
      'Not funded 1',
    ]);
    fireEvent.click(within(filters).getByRole('radio', { name: 'Open 1' }));
    expect(
      screen
        .getAllByRole('link')
        .filter((l) => l.hasAttribute('data-catalyst-proposal'))
        .map((l) => l.getAttribute('data-catalyst-proposal')),
    ).toEqual(['running']);
  });

  test('renders nothing for an entity without a Catalyst group', async () => {
    const fetchMock = respond(404, { message: 'none' });
    const { container } = view(
      <CatalystProposalsPanel slug="intersect" name="Intersect" />,
    );
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await vi.waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  test('says Catalyst Explorer is not answering and offers a retry', async () => {
    const fetchMock = respond(503, { message: 'down' });
    view(<CatalystProposalsPanel slug="txpipe" name="TxPipe" />);
    expect(
      await screen.findByText('Catalyst Explorer is not answering right now.'),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  });

  test('the rail adds no heading to the card it sits in, even when Catalyst Explorer fails', async () => {
    respond(503, { message: 'down' });
    view(<CatalystProposalsPanel slug="txpipe" name="TxPipe" variant="rail" />);
    expect(
      await screen.findByText('Catalyst Explorer is not answering right now.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('heading')).toBeNull();
  });

  test('rejects a proposal link that leaves Catalyst Explorer', () => {
    const tampered = {
      ...body,
      proposals: [proposal('x', { url: 'https://evil.example/x' })],
    };
    expect(catalystProposalsSchema.safeParse(tampered).success).toBe(false);
  });

  test('the rail variant scrolls its own list and links to its group', async () => {
    respond(200);
    view(<CatalystProposalsPanel slug="txpipe" name="TxPipe" variant="rail" />);
    const region = await screen.findByRole('region', {
      name: 'Project Catalyst proposals',
    });
    expect(region).toHaveTextContent('3/4 funded');
    expect(
      within(region).getByRole('link', { name: 'txpipe, opens in a new tab' }),
    ).toHaveAttribute('href', body.groups[0].url);
  });
});

test('the rail shows the rest on request when no group page lists them', async () => {
  const proposals = Array.from({ length: 8 }, (_, i) => proposal(`p${i}`));
  respond(200, {
    ...body,
    groups: [],
    summary: { ...body.summary, total: 8 },
    proposals,
  });
  view(<CatalystProposalsPanel slug="zkfold" name="zkFold" variant="rail" />);
  const region = await screen.findByRole('region', {
    name: 'Project Catalyst proposals',
  });
  expect(within(region).getAllByRole('link')).toHaveLength(6);
  fireEvent.click(within(region).getByRole('button', { name: 'Show all 8' }));
  expect(within(region).getAllByRole('link')).toHaveLength(8);
  fireEvent.click(within(region).getByRole('button', { name: 'Show fewer' }));
  expect(within(region).getAllByRole('link')).toHaveLength(6);
});

test('shows a USDM amount as USDM, not ada', async () => {
  respond(200, {
    ...body,
    summary: {
      ...body.summary,
      funding: [{ currency: 'USDM', awarded: 7500, received: 1500 }],
    },
    proposals: [proposal('usdm', { currency: 'USDM', amount: 7500 })],
  });
  view(<CatalystProposalsPanel slug="bankfi" name="BankFi" />);
  const tile = await screen.findByRole('link', { name: /Proposal usdm/ });
  expect(tile).toHaveTextContent('7,500 USDM');
  expect(tile).not.toHaveTextContent('₳');
  expect(document.querySelector('[data-currency="USDM"]')).toHaveTextContent(
    '1,500 USDM',
  );
});

test('shows six proposals at first and the rest on request', async () => {
  respond(200, {
    ...body,
    summary: {
      ...body.summary,
      total: 8,
      completed: 8,
      open: 0,
      didNotFinish: 0,
      funded: 8,
      notFunded: 0,
    },
    proposals: Array.from({ length: 8 }, (_, i) => proposal(`p${i}`)),
  });
  view(<CatalystProposalsPanel slug="txpipe" name="TxPipe" />);
  const tiles = () =>
    screen
      .getAllByRole('link')
      .filter((l) => l.hasAttribute('data-catalyst-proposal'));
  const more = await screen.findByRole('button', { name: 'Show all 8' });
  expect(tiles()).toHaveLength(6);
  fireEvent.click(more);
  expect(tiles()).toHaveLength(8);
  expect(screen.getByRole('button', { name: 'Show fewer' })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
});

test('totals what funded proposals were awarded against what they received, per currency', async () => {
  respond(200, {
    ...body,
    summary: {
      ...body.summary,
      funding: [
        { currency: 'ADA', awarded: 4986743, received: 4366972 },
        { currency: 'USD', awarded: 120320, received: 120320 },
      ],
    },
  });
  view(<CatalystProposalsPanel slug="txpipe" name="TxPipe" />);
  const region = await screen.findByRole('region', {
    name: 'Project Catalyst proposals by TxPipe',
  });
  expect(region).toHaveTextContent('Funding across 3 funded proposals');
  const ada = region.querySelector('[data-currency="ADA"]');
  expect(ada).toHaveTextContent('₳ 4,986,743 awarded');
  expect(ada).toHaveTextContent('₳ 4,366,972 received · 88%');
  expect(region.querySelector('[data-currency="USD"]')).toHaveTextContent(
    '$120,320 received · 100%',
  );
});

test('leaves the totals out when the API sends none', async () => {
  respond(200);
  view(<CatalystProposalsPanel slug="txpipe" name="TxPipe" />);
  await screen.findByRole('region', {
    name: 'Project Catalyst proposals by TxPipe',
  });
  expect(document.querySelector('[data-catalyst-funding]')).toBeNull();
});

describe('an entity whose proposals are linked one by one', () => {
  test('shows them without naming a group', async () => {
    respond(200, { ...body, groups: [] });
    view(<CatalystProposalsPanel slug="zkfold" name="zkFold" />);
    const region = await screen.findByRole('region', {
      name: 'Project Catalyst proposals by zkFold',
    });
    expect(region).toHaveTextContent(
      'From Catalyst Explorer, read on 17 December 2026',
    );
    expect(region).not.toHaveTextContent(/group/i);
    expect(region.querySelector('a[href*="/groups/"]')).toBeNull();
  });

  test('the card line is text, not a link', async () => {
    respond(200, { ...body, groups: [] });
    view(<CatalystSummaryStrip slug="zkfold" name="zkFold" />);
    expect(await screen.findByText(/on Catalyst/)).toBeInTheDocument();
    expect(screen.queryByRole('link')).toBeNull();
  });

  test.each([
    [{ catalystGroup: null, hasCatalystProposals: true }, true],
    [{ catalystGroup: null, hasCatalystProposals: false }, false],
    [{ catalystGroup: 'txpipe' }, true],
    [{ catalystGroup: null }, false],
  ])('%o reads Catalyst: %s', (entity, reads) => {
    expect(linksCatalyst(entity)).toBe(reads);
  });
});

describe('an entity with several Catalyst Explorer groups', () => {
  const groups = ['txpipe', 'txpipe-labs'].map((slug) => ({
    slug,
    url: `https://www.catalystexplorer.com/en/groups/${slug}/proposals`,
  }));

  test('links every group instead of one View group link', async () => {
    respond(200, { ...body, groups });
    view(<CatalystProposalsPanel slug="txpipe" name="TxPipe" />);
    const region = await screen.findByRole('region', {
      name: 'Project Catalyst proposals by TxPipe',
    });
    for (const group of groups)
      expect(
        within(region).getByRole('link', {
          name: `${group.slug}, opens in a new tab`,
        }),
      ).toHaveAttribute('href', group.url);
    expect(
      within(region).queryByRole('link', { name: /View group/ }),
    ).toBeNull();
  });

  test('the rail lists every group too', async () => {
    respond(200, { ...body, groups });
    view(<CatalystProposalsPanel slug="txpipe" name="TxPipe" variant="rail" />);
    for (const group of groups)
      expect(
        await screen.findByRole('link', {
          name: `${group.slug}, opens in a new tab`,
        }),
      ).toHaveAttribute('href', group.url);
  });

  test('reads an older API answer with a single group', () => {
    const { groups: _groups, ...rest } = body;
    const parsed = catalystProposalsSchema.parse({
      ...rest,
      group: body.groups[0],
    });
    expect(parsed.groups).toEqual(body.groups);
  });
});

describe('filterCatalystProposals', () => {
  test('not funded means anything but funded, whatever the completion', () => {
    expect(
      filterCatalystProposals(body.proposals, 'not-funded').map((p) => p.id),
    ).toEqual(['declined']);
    expect(filterCatalystProposals(body.proposals, 'all')).toHaveLength(4);
  });
});

describe('CatalystSummaryStrip', () => {
  test('summarises the record and opens the group in a new tab', async () => {
    respond(200);
    view(<CatalystSummaryStrip slug="txpipe" name="TxPipe" />);
    const strip = await screen.findByRole('link', {
      name: /^4 on Catalyst · 3 funded.*TxPipe, opens in a new tab$/,
    });
    expect(strip).toHaveAttribute('href', body.groups[0].url);
    expect(strip).toHaveAttribute('target', '_blank');
    expect(within(strip).getByText('TxPipe')).toHaveAttribute(
      'translate',
      'no',
    );
    expect(strip).toHaveTextContent('4 on Catalyst · 3 funded');
    expect(strip).toHaveTextContent('1 completed');
    expect(strip).toHaveTextContent('1 open');
    expect(strip).toHaveTextContent('1 did not finish');
  });

  test.each(Object.entries({ de, en, ja, sw, vi: viet, zh }))(
    'can be opened by saying what it shows in %s',
    async (locale, messages) => {
      respond(200);
      render(
        <NextIntlClientProvider locale={locale} messages={messages}>
          <QueryClientProvider client={new QueryClient()}>
            <CatalystSummaryStrip slug="txpipe" name="TxPipe" />
          </QueryClientProvider>
        </NextIntlClientProvider>,
      );
      const strip = await screen.findByRole('link');
      const spoken = (text: string) =>
        new RegExp(
          [...text.replace(/\s+/g, '')]
            .map((c) => RegExp.escape(c))
            .join('\\s*'),
        );
      const [summary, counts] = strip.firstElementChild!.children;
      const shown = [summary, ...counts.children].map((line) => {
        const text = line.cloneNode(true) as HTMLElement;
        text.querySelector('[aria-hidden]')?.remove();
        return text.textContent!;
      });
      expect(shown).toHaveLength(4);
      for (const text of [...shown, `TxPipe, ${messages.ui.opensInNewTab}`])
        expect(strip).toHaveAccessibleName(spoken(text));
    },
  );
});
