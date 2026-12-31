import { expect, test, vi } from 'vitest';
import { fireEvent, screen, within } from '@testing-library/react';
import { createAgent } from '@ui-sdk/react/agent';
import { renderUi, expectNoAxeViolations } from './ui/helpers';
import { ProposalPage } from '@/components/proposals/ProposalPage';
import { detailFromEnvelope } from '@/lib/proposalDetail';
import { envelope } from '@/dev/fixtures/proposalDetail';
import grantEnvelope from '../../../cypress/fixtures/proposal-grant.json';
function found() {
  return { status: 'found' as const, value: detailFromEnvelope(envelope)! };
}
test('renders record context, safe source text and single outline without truncating identifiers', () => {
  const { container } = renderUi(
    <ProposalPage
      id="20"
      result={found()}
      onRetry={vi.fn()}
      pollState="none"
    />,
  );
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
    'Libraries for all',
  );
  const crumbs = screen.getByRole('navigation', {
    name: 'Proposal breadcrumb',
  });
  expect(
    within(crumbs).getByRole('link', { name: 'Our group' }),
  ).toHaveAttribute(
    'href',
    '/en/cardano-governance-proposals?group=group&cycle=round-2',
  );
  expect(
    within(crumbs).queryByRole('link', { name: 'Proposals' }),
  ).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 4 })).toHaveTextContent(
    'Heading',
  );
  expect(container.querySelector('script, img')).toBeNull();
  expect(container.textContent).toContain('<script>alert(1)</script>');
  expect(screen.getByRole('link', { name: /Safe source/ })).toHaveAttribute(
    'rel',
    'noopener noreferrer',
  );
  expect(
    screen.queryByRole('link', { name: /Unsafe source/ }),
  ).not.toBeInTheDocument();
  expect(
    container
      .querySelector('[data-slot="response"]')!
      .compareDocumentPosition(
        container.querySelector('[data-slot="proposal-body"]')!,
      ) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  const costs = screen.getByRole('region', { name: 'Cost breakdown' });
  expect(costs).toHaveAttribute('data-table-scroll');
  expect(costs).toHaveAttribute('tabindex', '0');
  expect(costs.querySelector(':scope > table > tfoot')).toHaveTextContent(
    'Total requested',
  );
  expect(
    screen.getByText('No DRep poll has been published for this proposal.'),
  ).toBeInTheDocument();
});
test('closed cycles cannot render a stale warning or response action', async () => {
  const value = found();
  value.value.record!.cycle.state = 'closed';
  const { container } = renderUi(
    <ProposalPage
      id="20"
      result={value}
      onRetry={vi.fn()}
      freshness={{ stale: true }}
      slots={{ response: <button>Respond now</button> }}
    />,
  );
  expect(screen.queryByText('Data may be stale')).not.toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Respond now' }),
  ).not.toBeInTheDocument();
  expect(screen.getByText(/read-only for everyone/)).toBeInTheDocument();
  await expectNoAxeViolations(container);
});
test('three states stay distinct and retry is an SDK named action', () => {
  const retry = vi.fn();
  const agent = createAgent();
  renderUi(
    <ProposalPage id="20" result={{ status: 'failed' }} onRetry={retry} />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(retry).toHaveBeenCalledOnce();
  expect(agent.snapshot().some((x) => x.label === 'Try again')).toBe(true);
});
test.each(['loading', 'failed', 'not-found'] as const)(
  'accessible %s state with list recovery',
  async (status) => {
    const { container } = renderUi(
      <ProposalPage
        id="20"
        result={{ status: status === 'loading' ? 'failed' : status }}
        loading={status === 'loading'}
        onRetry={vi.fn()}
      />,
    );
    expect(
      screen.getByRole('link', { name: 'Back to proposals' }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    await expectNoAxeViolations(container);
  },
);
test('copies canonical address, excluding query and fragment', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  });
  renderUi(
    <ProposalPage
      id="20"
      result={found()}
      onRetry={vi.fn()}
      canonicalUrl="https://www.1694.io/en/cardano-governance-proposals/20"
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));
  expect(writeText).toHaveBeenCalledWith(
    'https://www.1694.io/en/cardano-governance-proposals/20',
  );
  expect(await screen.findByText('Link copied')).toBeInTheDocument();
});

test('clipboard refusal leaves a selectable canonical address without a success claim', async () => {
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: vi.fn().mockRejectedValue(new Error('Denied')) },
  });
  renderUi(
    <ProposalPage
      id="20"
      result={found()}
      onRetry={vi.fn()}
      canonicalUrl="https://www.1694.io/en/cardano-governance-proposals/20"
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));
  expect(
    await screen.findByText('Copy failed. Select and copy the address below.'),
  ).toBeInTheDocument();
  expect(
    screen.getByText('https://www.1694.io/en/cardano-governance-proposals/20'),
  ).toHaveClass('select-all');
  expect(screen.queryByText('Link copied')).not.toBeInTheDocument();
});

test('full mandate survives the envelope boundary and occupies the source stack after the decision', async () => {
  const { mandate } = await import('../fixtures/mandate');
  const value = {
    status: 'found' as const,
    value: detailFromEnvelope({
      ...envelope,
      record: { ...envelope.record, mandateAction: mandate },
    })!,
  };
  const { container, unmount } = renderUi(
    <ProposalPage
      id="20"
      result={value}
      onRetry={vi.fn()}
      slots={{ decision: <p>Decision widget</p> }}
    />,
  );
  const card = screen.getByRole('article', { name: 'Mandate action' });
  expect(card).toHaveTextContent('The on-chain mandate title');
  expect(card.querySelectorAll('[data-tally-bar]')).toHaveLength(3);
  expect(
    container.querySelector('[data-slot="source-stack"]'),
  ).toContainElement(card);
  expect(
    screen.getByText('Decision widget').compareDocumentPosition(card) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  unmount();
  value.value.record!.mandateAction = null;
  const next = renderUi(
    <ProposalPage id="20" result={value} onRetry={vi.fn()} />,
  );
  expect(next.container.querySelector('[data-slot="mandate"]')).toBeNull();
  expect(screen.queryByRole('heading', { name: 'Mandate action' })).toBeNull();
});

test.each([
  'committee',
  'dao-member-vote',
  'operating-group',
  'none-published',
])('nonpoll %s suppresses an injected response slot even when open', (kind) => {
  const value = found();
  value.value.record!.group.mechanism = {
    kind,
    title: 'Recorded decision',
    how: 'Recorded process',
  };
  renderUi(
    <ProposalPage
      id="20"
      result={value}
      onRetry={vi.fn()}
      slots={{ response: <button>Review response</button> }}
    />,
  );
  expect(
    screen.queryByRole('button', { name: 'Review response' }),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole('heading', { name: 'Recorded decision', level: 2 }),
  ).toBeInTheDocument();
});

test('the decision slot does not wrap the decision card in a second region', () => {
  renderUi(<ProposalPage id="20" result={found()} onRetry={vi.fn()} />);
  expect(
    screen.queryByRole('region', { name: 'Group decision' }),
  ).not.toBeInTheDocument();
});

test('renders synced Markdown and the Intersect link without rendering raw HTML', () => {
  const id = '69fdc9b261c4f060e2fef6c9';
  const viewUrl = `https://hydra-voting.intersectmbo.org/votes/cardano-budget-2026/${id}`;
  const value = detailFromEnvelope({
    record: {
      ...envelope.record,
      id,
      upstreamText: {
        summary: '**Verified summary**\n\n<script>unsafe</script>',
        rationale: '*More useful detail*',
        viewUrl,
        withdrawn: true,
      },
      upstreamPoll: {
        yesShare: 59.53,
        responses: 90,
        state: 'certified',
        certifiedAt: '2026-06-19T15:47:55.719Z',
      },
    },
  });
  expect(value?.record?.upstreamText?.viewUrl).toBe(viewUrl);
  const { container } = renderUi(
    <ProposalPage
      id={id}
      result={{ status: 'found', value: value! }}
      onRetry={vi.fn()}
      pollState="none"
    />,
  );
  const section = within(
    screen.getByRole('region', { name: 'Off-chain proposal from Intersect' }),
  );
  expect(section.getByText('Verified summary').tagName).toBe('STRONG');
  expect(section.getByText('More useful detail').tagName).toBe('EM');
  expect(section.getByText('Withdrawn')).toBeInTheDocument();
  expect(section.getByText('90 responses')).toBeInTheDocument();
  expect(section.getByText('90 responses').parentElement?.textContent).toMatch(
    /Certified .*2026/,
  );
  expect(
    section.getByRole('link', { name: /View at Intersect/ }),
  ).toHaveAttribute('href', viewUrl);
  expect(container.querySelector('script')).toBeNull();
});

const proposerText = {
  summary: 'What it is about.',
  rationale: null,
  viewUrl: 'https://intersect.ekklesia.vote/proposals/680d1b64565577986442d28e',
  withdrawn: false,
  answers: {
    problem: 'The **problem**.',
    benefit: 'The benefit.',
    deliverables: 'The deliverables.',
    resourcing: 'The people.',
    experience: 'The experience.',
    maintenance: 'The upkeep.',
  },
  links: [
    { name: 'Site', url: 'https://example.org/' },
    { name: 'Unsafe', url: 'javascript:alert(1)' },
  ],
};
const withText = (record: object) =>
  renderUi(
    <ProposalPage
      id="680d1b64565577986442d28e"
      result={{
        status: 'found',
        value: detailFromEnvelope({
          record: { ...envelope.record, ...record },
        })!,
      }}
      onRetry={vi.fn()}
      pollState="none"
    />,
  );
const sectionText = (container: HTMLElement, id: string) =>
  container.querySelector(`section#${id}`)?.textContent;

test('shows what the proposer wrote on the ballot under its own headings', () => {
  const { container } = withText({ upstreamText: proposerText });
  expect(sectionText(container, 'problem')).toContain('The problem.');
  expect(sectionText(container, 'benefit')).toContain('The benefit.');
  expect(sectionText(container, 'deliverables')).toContain('The deliverables.');
  expect(sectionText(container, 'resourcing')).toContain('The people.');
  expect(sectionText(container, 'maintenance')).toContain('The upkeep.');
  expect(sectionText(container, 'who')).toContain('The experience.');
  expect(sectionText(container, 'who')).not.toContain('has not been imported');
  expect(screen.getByRole('link', { name: /^Site/ })).toHaveAttribute(
    'href',
    'https://example.org/',
  );
  expect(screen.queryByRole('link', { name: /Unsafe/ })).toBeNull();
  const contents = within(
    screen.getByRole('navigation', { name: 'On this page' }),
  );
  expect(contents.getByRole('link', { name: 'Deliverables' })).toHaveAttribute(
    'href',
    '#deliverables',
  );
});

test('a proposal without ballot text has no empty extra headings', () => {
  const { container } = withText({});
  expect(container.querySelector('section#problem')).not.toBeNull();
  expect(container.querySelector('section#deliverables')).toBeNull();
  expect(container.querySelector('section#resourcing')).toBeNull();
  expect(container.querySelector('section#maintenance')).toBeNull();
});

test('a funded proposal also shows what its proposer wrote', () => {
  const { container } = withText({
    action: { id: 'a#0' },
    upstreamText: proposerText,
  });
  expect(sectionText(container, 'problem')).toContain('The problem.');
  expect(sectionText(container, 'deliverables')).toContain('The deliverables.');
  expect(sectionText(container, 'costs')).toBeUndefined();
});

test('a committee grant shows its grant details instead of poll and response blocks', async () => {
  const value = found();
  const record = value.value.record!;
  record.kind = 'grant';
  record.grant = {
    committee: 'Cardano Product Committee',
    programme: '2026 Product Committee research grants',
    grantee: 'NexTrium',
    deliverable: 'L2 adoption and interoperability demand study',
    status: { text: 'Awarded Jun 2026 – in delivery', state: 'in-progress' },
    milestones: [
      {
        id: 'm1',
        label: 'Milestone 1',
        state: 'delivered',
        evidence: ['https://github.com/IntersectMBO/product-website/pull/61'],
      },
    ],
    source: {
      name: 'Product Committee GitBook',
      url: 'https://productcommittee.docs.intersectmbo.org/',
      readAt: '2026-12-20',
    },
  };
  const { container } = renderUi(
    <ProposalPage
      id="20"
      result={value}
      onRetry={vi.fn()}
      slots={{ response: <button>Respond now</button> }}
    />,
  );
  expect(
    screen.getByRole('heading', { name: 'Grant status' }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole('region', { name: 'Grant details' }),
  ).toBeInTheDocument();
  expect(screen.getByText(/1 of 1 milestones delivered/)).toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Respond now' }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByText('No DRep poll has been published for this proposal.'),
  ).not.toBeInTheDocument();
  await expectNoAxeViolations(container);
});

test('a committee grant shows what was awarded, not the terms of a proposal', () => {
  const value = detailFromEnvelope(grantEnvelope)!;
  renderUi(
    <ProposalPage
      id={grantEnvelope.record.id}
      result={{ status: 'found', value }}
      onRetry={vi.fn()}
    />,
  );
  const figure = (name: string) =>
    screen.getByText(name, { selector: 'dt' }).nextElementSibling;
  expect(figure('Awarded')).toHaveTextContent('70,000');
  expect(figure('Requested')).not.toHaveTextContent(/\d/);
  expect(figure('Distributed')).not.toHaveTextContent(/\d/);
  expect(
    screen.queryByText('Contract type', { selector: 'dt' }),
  ).not.toBeInTheDocument();
});

test('a linked proposal shows its reviewed track record', () => {
  const value = found();
  value.value.record!.trackRecord = {
    basis: 'grantee',
    evidence: 'Proposer and grantee are the same organisation.',
    recordedOn: '2026-12-20',
    grants: 2,
    awarded: { availability: 'measured', value: 176000 },
    unpublishedAmounts: 0,
    milestones: { delivered: 9, total: 9 },
    rounds: [
      {
        group: 'intersect',
        cycle: 'intersect-grants-2024',
        label: '2024 Intersect community grants',
      },
    ],
    items: [],
  };
  renderUi(<ProposalPage id="20" result={value} onRetry={vi.fn()} />);
  expect(
    screen.getByRole('region', { name: 'Track record' }),
  ).toBeInTheDocument();
});

test('an unpaid member request shows its vote and outcome instead of empty proposal sections', () => {
  const value = detailFromEnvelope(structuredClone(envelope))!;
  const record = value.record as Record<string, unknown>;
  record.kind = 'proposal';
  record.action = false;
  record.memberRequest = {
    summary: 'Build an API for on-chain challenges.',
    usd: 85000,
    payoutPriceUsd: 0.21152,
    votes: { yes: 19, no: 15, abstain: 4 },
    outcome: 'no-funds-left',
    links: [],
    kpis: [],
    source: {
      name: 'Round 2 results sheet',
      url: 'https://example.org/results',
      readAt: '2026-12-28',
    },
    kpiSource: null,
  };
  renderUi(
    <ProposalPage
      id="20"
      result={{ status: 'found', value }}
      onRetry={vi.fn()}
    />,
  );
  expect(
    screen.getByRole('heading', { name: 'The funding request' }),
  ).toBeInTheDocument();
  expect(screen.getByText('19 yes · 15 no · 4 abstain')).toBeInTheDocument();
  expect(screen.getByText('Passed, no money left')).toBeInTheDocument();
  expect(
    screen.queryByRole('heading', { name: 'Problem statement' }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole('navigation', { name: 'On this page' }),
  ).not.toBeInTheDocument();
});
