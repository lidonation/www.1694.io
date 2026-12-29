import { createAgent } from '@ui-sdk/react/agent';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, test, vi } from 'vitest';
import { fireEvent, screen, within } from '@testing-library/react';
import { ProposalPage } from '@/components/proposals/ProposalPage';
import { detailFromEnvelope } from '@/lib/proposalDetail';
import axios from '@/services/axiosInstance';
import { onchainEnvelope } from '@/dev/fixtures/proposalOnchain';
import { renderUi, expectNoAxeViolations } from '../ui/helpers';
function page(input: unknown = onchainEnvelope()) {
  const value = detailFromEnvelope(input)!;
  return renderUi(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ProposalPage
        id="onchain"
        result={{ status: 'found', value }}
        onRetry={vi.fn()}
      />
    </QueryClientProvider>,
  );
}
test('renders five ordered h2 sections, steps as words and on-chain header facts', () => {
  const input = onchainEnvelope();
  input.record.title = 'Older curated title';
  const { container } = page(input);
  const headings = [
    ...container.querySelectorAll('[data-slot="proposal-body"] h2'),
  ].map((h) => h.textContent);
  expect(headings).toEqual([
    'Funding steps',
    'On-chain identity',
    'Governance outcome',
    'Awarded and distributed',
    'Returned to treasury',
  ]);
  for (const word of [
    'Reached',
    'At this step',
    'Not reached',
    'Off chain',
    'On chain',
    'DAO contract',
  ])
    expect(screen.getAllByText(new RegExp(word)).length).toBeGreaterThan(0);
  expect(
    screen.getByText('The step names are intersect’s words.'),
  ).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
    '₳ Funding for libraries',
  );
  expect(
    within(container.querySelector('header')!).getByRole('link', {
      name: /View the action/,
    }),
  ).toBeInTheDocument();
  expect(screen.queryByText('Amount in USD')).not.toBeInTheDocument();
});
test.each([
  ['voting', 'Voting open'],
  ['voting_open', 'Voting open'],
  ['expired', 'Expired'],
])(
  'governance outcome status %s reads as %s with no epoch placeholder',
  (status, words) => {
    const input = onchainEnvelope();
    page({
      ...input,
      record: { ...input.record, action: { ...input.record.action!, status } },
    });
    const outcome = screen
      .getByRole('heading', { name: 'Governance outcome' })
      .closest('section')!;
    expect(within(outcome).getByText(words)).toBeVisible();
    expect(outcome.textContent).not.toMatch(/\{epoch\}|until epoch|status\./);
  },
);
test('a not-imported action keeps its identity without a link in the proposal header', () => {
  const input = onchainEnvelope();
  const id = input.record.action!.id;
  const { container } = page({
    ...input,
    record: {
      ...input.record,
      action: {
        availability: 'not imported',
        id,
        reason: 'Missing on Preview',
      },
    },
  });
  expect(
    within(container.querySelector('header')!).queryByRole('link', {
      name: /View the action/,
    }),
  ).not.toBeInTheDocument();
  expect(screen.getByText(id)).toBeVisible();
});
test('identity retains complete values and named shared copy controls', async () => {
  const agent = createAgent();
  const input = onchainEnvelope();
  page(input);
  expect(
    agent
      .snapshot()
      .some((control) => control.label === 'Copy CIP-129 action id'),
  ).toBe(true);
  const write = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('navigator', { clipboard: { writeText: write } });
  const identity = screen
    .getByRole('heading', { name: 'On-chain identity' })
    .closest('section')!;
  for (const value of [
    input.record.action!.id,
    'a'.repeat(64) + '#1',
    input.record.action!.metadata.url,
    'b'.repeat(64),
    ...input.record.action!.withdrawals.map((w) => w.address),
  ])
    expect(identity.textContent).toContain(value);
  fireEvent.click(
    within(identity).getByRole('button', { name: 'Copy CIP-129 action id' }),
  );
  expect(write).toHaveBeenCalledWith(input.record.action!.id);
  vi.unstubAllGlobals();
});
test('withdrawal uses canonical thresholds and counts without pool tally', () => {
  page();
  const section = screen
    .getByRole('heading', { name: 'Governance outcome' })
    .closest('section')!;
  expect(section.textContent).toContain('67%');
  expect(section.textContent).toContain('66.67%');
  expect(section.textContent).toContain('Votes cast: 7 yes, 2 no, 1 abstain.');
  expect(section.textContent).toContain('Stake pools do not vote');
  expect(within(section).queryByText('Stake pools')).not.toBeInTheDocument();
});
test.each(['intersect', 'amaru', 'cardano-builder-dao', 'alphagrowth'])(
  'retains the %s return and payment distinctions with accessible outline',
  async (group) => {
    const { container } = page(onchainEnvelope(group));
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    if (group === 'intersect')
      expect(
        screen.getByText('Not attributable to one proposal'),
      ).toBeInTheDocument();
    if (group === 'amaru') {
      expect(container.textContent).toContain('920');
      expect(
        screen.getAllByRole('link', { name: /wallet/i }).length,
      ).toBeGreaterThan(0);
    }
    if (group === 'cardano-builder-dao') {
      expect(screen.getByText(/This award has no action/)).toBeInTheDocument();
      expect(screen.getAllByText('No figure from the group')).toHaveLength(4);
      expect(screen.getByText(/Scanned: Two distribution/)).toBeInTheDocument();
    }
    if (group === 'alphagrowth')
      expect(
        screen.getByText(
          'Awards, payments to recipients and decisions: not published.',
        ),
      ).toBeInTheDocument();
    await expectNoAxeViolations(container);
  },
);
test('each contract links to its own Sundae project, and one without an address keeps its source', () => {
  const original = onchainEnvelope();
  const [base] = original.record.distribution.contracts;
  const sundae = 'https://treasury.sundae.fi/budgets/' + 'a'.repeat(56);
  const contracts = [
    { ...base, id: 'EC-0001-25', projectUrl: `${sundae}/project/EC-0001-25` },
    {
      ...base,
      id: 'EC-0011-25 EC-0005-25',
      projectUrl: `${sundae}/project/EC-0011-25%20EC-0005-25`,
    },
    { ...base, id: 'unlisted', projectUrl: undefined },
    { ...base, id: 'unsafe', projectUrl: 'javascript:alert(1)' },
  ];
  page({
    ...original,
    record: {
      ...original.record,
      distribution: { ...original.record.distribution, contracts },
    },
  });
  const section = within(
    screen
      .getByRole('heading', { name: 'Awarded and distributed' })
      .closest('section')!,
  );
  const links = section.getAllByRole('link', {
    name: /^View project on Sundae/,
  });
  expect(links.map((link) => link.getAttribute('href'))).toEqual([
    `${sundae}/project/EC-0001-25`,
    `${sundae}/project/EC-0011-25%20EC-0005-25`,
  ]);
  expect(links[0]).toHaveAccessibleName(
    /^View project on Sundae EC-0001-25\s*\(/,
  );
  expect(links[1]).toHaveAccessibleName(
    /^View project on Sundae EC-0011-25 EC-0005-25\s*\(/,
  );
  expect(
    section
      .getAllByRole('link', { name: new RegExp(base.source.name) })
      .map((link) => link.getAttribute('href')),
  ).toEqual([base.source.url, base.source.url]);
});
test('stablecoin progress uses actual milestone rows and no ada bar', () => {
  const original = onchainEnvelope();
  const distribution = {
    ...original.record.distribution,
    mode: 'milestones',
    parts: null,
    completed: 3,
    total: 12,
    contracts: [
      {
        ...original.record.distribution.contracts[0],
        currency: 'USDM',
        milestones: Array.from({ length: 12 }, (_, i) => ({
          // Real projects repeat their labels; only the position is unique.
          id: `m${i % 6}`,
          position: i + 1,
          asset: i === 11 ? 'ADA' : 'USDM',
          amount: '100.25',
          state: i < 3 ? 'paid' : i === 10 ? 'replaced' : 'scheduled',
          claimFrom: '2026-01-01T00:00:00.000Z',
          changedAt: '2026-01-01T00:00:00.000Z',
          txHash: 'e'.repeat(64),
        })),
      },
    ],
  };
  const input = { ...original, record: { ...original.record, distribution } };
  const { container } = page(input);
  expect(screen.getByText('3 of 12 milestones completed')).toBeInTheDocument();
  expect(container.querySelector('[data-bar-part]')).toBeNull();
  const amounts = [...container.querySelectorAll('ol li')].map(
    ({ textContent }) => /100\.25\sUSDM|₳\s100\.25/.exec(textContent!)?.[0],
  );
  expect(
    amounts.filter((amount) => amount === '100.25\u00a0USDM'),
  ).toHaveLength(11);
  expect(amounts.at(-1)).toMatch(/^₳/);
  expect(screen.getByText('Replaced')).toBeInTheDocument();
});
test('failed on-chain validation never forwards arbitrary fields or loses proposal identity', () => {
  const input = onchainEnvelope();
  const extra = {
    ...input,
    record: {
      ...input.record,
      action: { ...input.record.action, privateKey: 'NEVER-SERIALIZE' },
    },
  };
  expect(JSON.stringify(detailFromEnvelope(extra))).not.toContain(
    'NEVER-SERIALIZE',
  );
  input.record.distribution.parts.paid = -1;
  page(input);
  expect(
    screen.getByRole('heading', { name: 'On-chain identity' }),
  ).toBeInTheDocument();
  expect(document.querySelector('[data-bar-part]')).toBeNull();
});
test('a group with reported figures but no rounds never shows or fetches round totals', () => {
  const get = vi.spyOn(axios, 'get');
  const input = onchainEnvelope('intersect');
  const record = input.record as typeof input.record & {
    roundReportedFigures: unknown[];
  };
  record.roundReportedFigures = [
    {
      metric: 'distributed_ada',
      sourceName: 'Group website',
      url: 'https://example.com/total',
      value: 1000,
      readAt: '2026-11-19',
      note: 'Group total',
    },
  ];
  page(input);
  expect(screen.getByText('This award')).toBeInTheDocument();
  for (const round of ['Round 1', 'Round 2', 'Both rounds'])
    expect(screen.queryByText(round)).not.toBeInTheDocument();
  expect(get.mock.calls.some(([path]) => String(path).includes('round-'))).toBe(
    false,
  );
  get.mockRestore();
});
test('one malformed subsection keeps the valid identity beside it', () => {
  const input = onchainEnvelope();
  input.record.distribution.parts.paid = -1;
  page(input);
  const identity = screen
    .getByRole('heading', { name: 'On-chain identity' })
    .closest('section')!;
  expect(identity.textContent).toContain('a'.repeat(64) + '#1');
  expect(document.querySelector('[data-bar-part]')).toBeNull();
});
test('measured withdrawals with no rows show the recipient as unavailable', () => {
  const input = onchainEnvelope();
  input.record.action!.withdrawals = [];
  page(input);
  const identity = screen
    .getByRole('heading', { name: 'On-chain identity' })
    .closest('section')!;
  expect(within(identity).getByText('Recipient')).toBeInTheDocument();
  expect(within(identity).getAllByText('Not imported').length).toBeGreaterThan(
    0,
  );
});
test('a linked action the gateway could not read keeps its id and says so, never "Not imported"', () => {
  const input = onchainEnvelope();
  const record = input.record as unknown as Record<string, unknown>;
  record.action = {
    availability: 'unavailable',
    id: 'gov_action1x',
    reason: 'The Cardano gateway could not read this action.',
  };
  page(input);
  const identity = screen
    .getByRole('heading', { name: 'On-chain identity' })
    .closest('section')!;
  expect(identity.textContent).toContain('gov_action1x');
  expect(
    within(identity).getByText(
      'The chain could not be read just now. Try again in a few minutes.',
    ),
  ).toBeInTheDocument();
  expect(within(identity).queryByText('Not imported')).not.toBeInTheDocument();
});
