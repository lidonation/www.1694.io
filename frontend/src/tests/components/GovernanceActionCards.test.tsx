import { fireEvent, screen, within } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import {
  ActionTreasury,
  ActionOrigin,
} from '@/components/governance/GovernanceActionFunding';
import type { ActionCards } from '@/services/requests/governanceActionCards.contract';
import { renderUi } from './ui/helpers';
import { wholeText } from '@/tests/utils/wholeText';
const missing = {
  availability: 'not published' as const,
  reason: 'No public figure',
};
const measured = {
  availability: 'measured' as const,
  value: 25,
  unit: 'ADA' as const,
  source: { name: 'Chain', url: 'https://example.com', readAt: '2026-12-01' },
  mark: 'verified' as const,
  note: 'Read on chain',
  scanned: 'all addresses',
};
export const treasury = (): NonNullable<ActionCards['treasury']> => ({
  withdrawals: ['a', 'b', 'c'].map((c, i) => ({
    address: `stake1${c.repeat(95)}`,
    amountLovelace: '1000000',
    isScript: i === 1,
  })),
  withdrawalsAvailability: 'measured',
  awarded: { availability: 'measured', amountLovelace: '9007199254740993' },
  distributed: measured,
  returned: { ...measured, value: 0 },
  distribution: null,
});
export const mandate = (): ActionCards['origin']['mandates'][number] => ({
  group: {
    slug: 'dao',
    name: 'Builder DAO',
    fundingModel: 'lump-sum',
    logo: {
      light: '/images/funding-groups/dao.svg',
      dark: '/images/funding-groups/dao.svg',
      icon: '/images/funding-groups/dao.svg',
    },
  },
  cycle: { slug: 'round', label: 'Round 1' },
  fundedProposalCount: 20,
  fundedProposals: [
    { id: 'p1', title: 'Public project', kind: 'award', awarded: measured },
  ],
});
test('enacted treasury keeps full recipients and copies each, marks only script credential', async () => {
  const r = treasury();
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  });
  renderUi(
    <ActionTreasury treasury={r} status="enacted" groupName="Builder DAO" />,
  );
  expect(
    screen.getByText(
      'The chain shows no return to the treasury from this withdrawal.',
    ),
  ).toBeVisible();
  expect(screen.getAllByText('script address')).toHaveLength(1);
  for (const w of r.withdrawals) {
    expect(screen.getByText(w.address)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: `Copy ${w.address}` }));
    await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith(w.address));
  }
});
for (const status of ['voting', 'ratified', 'expired', 'dropped'] as const)
  test(`${status} has correct withdrawal tense, zero award, no distribution or return`, () => {
    renderUi(
      <ActionTreasury
        treasury={treasury()}
        status={status}
        groupName="Builder DAO"
      />,
    );
    expect(
      screen.getByText(
        status === 'voting' || status === 'ratified'
          ? 'To be paid to'
          : 'Would have been paid to',
      ),
    ).toBeVisible();
    expect(
      screen.getByText(
        status === 'voting' || status === 'ratified'
          ? 'Nothing is withdrawn until the action is enacted.'
          : 'This action was not enacted, so nothing was withdrawn.',
      ),
    ).toBeVisible();
    expect(screen.queryByText('Returned to treasury')).toBeNull();
  });
const limit = {
  amountLovelace: '500000000000000',
  firstEpoch: 613,
  lastEpoch: 713,
  url: 'https://gov.tools/governance_actions/a75645e0871f3dbb6207df867d9bd6a1a3a5befa40d68df6da651db4d6607fbf#0',
  sharePercent: 24,
};
test('an enacted award states its share of the Net Change Limit in words beside the ring', () => {
  const r = treasury();
  r.awarded = { availability: 'measured', amountLovelace: '120000000000000' };
  r.netChangeLimit = limit;
  const { container } = renderUi(
    <ActionTreasury treasury={r} status="enacted" groupName="Intersect" />,
  );
  expect(
    screen.getByText(wholeText(/^24% of the ₳\s500M Net Change Limit$/)),
  ).toBeVisible();
  expect(screen.getByText('Epochs 613 to 713')).toBeVisible();
  expect(
    screen.getByRole('link', { name: /Read the Net Change Limit action/ }),
  ).toHaveAttribute('href', limit.url);
  const arc = container.querySelector('circle[stroke-dasharray]');
  expect(arc).toHaveAttribute('stroke-dasharray', '24 100');
  expect(arc?.closest('svg')).toHaveAttribute('aria-hidden', 'true');
});
test('a share over the limit is stated in full while the ring stays closed', () => {
  const r = treasury();
  r.netChangeLimit = { ...limit, sharePercent: 120 };
  const { container } = renderUi(
    <ActionTreasury treasury={r} status="enacted" groupName="Intersect" />,
  );
  expect(screen.getByText(/^120% of the/)).toBeVisible();
  expect(container.querySelector('circle[stroke-dasharray]')).toHaveAttribute(
    'stroke-dasharray',
    '100 100',
  );
});
test('a share that rounds to zero is stated as under 0.1%, never as 0%', () => {
  const r = treasury();
  r.netChangeLimit = { ...limit, sharePercent: 0 };
  renderUi(
    <ActionTreasury treasury={r} status="enacted" groupName="Intersect" />,
  );
  expect(screen.getByText(/^<0\.1% of the/)).toBeVisible();
  expect(screen.queryByText(/^0% of the/)).toBeNull();
});
test('no ring is drawn without a limit, or before enactment', () => {
  const { container, unmount } = renderUi(
    <ActionTreasury treasury={treasury()} status="enacted" groupName="DAO" />,
  );
  expect(container.querySelector('circle[stroke-dasharray]')).toBeNull();
  expect(screen.queryByText(/Net Change Limit/)).toBeNull();
  unmount();
  const r = treasury();
  r.netChangeLimit = limit;
  renderUi(<ActionTreasury treasury={r} status="voting" groupName="DAO" />);
  expect(screen.queryByText(/Net Change Limit/)).toBeNull();
});
test('unpublished figures never become zero and a group-level return is not an action amount', () => {
  const r = treasury();
  r.distributed = missing;
  r.returned = {
    availability: 'not attributable',
    reason: 'Group aggregate',
    scope: 'group',
    figure: measured,
  };
  renderUi(
    <ActionTreasury treasury={r} status="enacted" groupName="Intersect" />,
  );
  expect(screen.getByText('Not published')).toBeVisible();
  expect(screen.getByText('Not attributable')).toBeVisible();
  expect(
    screen.getByRole('link', { name: /Link the organisation/ }),
  ).toBeVisible();
  expect(screen.queryByText('₳ 0')).toBeNull();
});
test('stablecoin progress uses milestones and never the unpublished ADA paid total', () => {
  const r = treasury();
  r.distributed = missing;
  r.distribution = {
    mode: 'milestones',
    availability: 'measured',
    contracts: [
      {
        id: 'contract',
        currency: 'USDM',
        source: measured.source,
        link: 'matched',
        note: 'Matched from the public record',
      },
    ],
    matched: true,
    completed: 3,
    total: 12,
    noMatchedContract: missing,
  };
  renderUi(
    <ActionTreasury treasury={r} status="enacted" groupName="Builder DAO" />,
  );
  expect(screen.getByText('Milestones completed: 3 of 12')).toBeVisible();
  expect(screen.getByText(/a stablecoin/)).toBeVisible();
});
for (const label of ['v2.1', 'Round 1', '2025 Cardano Budget'])
  test(`mandate preserves ${label} and links all awards at exact scope`, () => {
    const m = mandate();
    m.cycle.label = label;
    renderUi(
      <ActionOrigin
        origin={{ kind: 'linked', proposals: [], mandates: [m] }}
      />,
    );
    expect(screen.getByText(label)).toBeVisible();
    expect(
      screen.getByRole('link', { name: 'View all 20 awards' }),
    ).toHaveAttribute(
      'href',
      '/en/cardano-governance-proposals?group=dao&cycle=round',
    );
  });
test('unpublished mandate awards and no-known-origin states are explicit', () => {
  const m = mandate();
  m.fundedProposalCount = null;
  m.fundedProposals = [];
  const { unmount } = renderUi(
    <ActionOrigin origin={{ kind: 'linked', proposals: [], mandates: [m] }} />,
  );
  expect(
    screen.getByText(/Builder DAO has not published the awards/),
  ).toBeVisible();
  unmount();
  renderUi(
    <ActionOrigin origin={{ kind: 'none', proposals: [], mandates: [] }} />,
  );
  expect(
    screen.getByText('No off-chain proposal is linked to this action'),
  ).toBeVisible();
});
test('carried proposal keeps group decision separate from on-chain tally', () => {
  const m = mandate();
  const p = {
    ...m,
    ...m.fundedProposals[0],
    decision: {
      mechanism: {
        kind: 'drep-poll' as const,
        title: 'DRep poll, off chain',
        how: 'Weighted poll',
        passed: 'Threshold passed',
        recordedAt: [],
      },
      finalTally: {
        yesSharePercent: '71.2',
        noSharePercent: '28.8',
        capturedAt: '2026-06-02T00:00:00Z',
      },
      reportedPoll: null,
    },
  };
  renderUi(
    <ActionOrigin origin={{ kind: 'linked', proposals: [p], mandates: [] }} />,
  );
  expect(
    within(
      screen.getByRole('region', { name: 'Where it came from' }),
    ).getByText(/71.2/),
  ).toBeVisible();
  expect(screen.getByText(/separate from the on-chain vote/)).toBeVisible();
});

test('per-proposal mandate lists four published proposals and all-count link', () => {
  const m = mandate();
  m.group.fundingModel = 'per-proposal';
  m.fundedProposalCount = 39;
  renderUi(
    <ActionOrigin origin={{ kind: 'linked', proposals: [], mandates: [m] }} />,
  );
  expect(screen.getByText('Proposals funded under it (39)')).toBeVisible();
  expect(
    screen.getByRole('link', { name: 'View all 39 proposals' }),
  ).toHaveAttribute(
    'href',
    '/en/cardano-governance-proposals?group=dao&cycle=round',
  );
});
test('a group without an icon (Intersect in the catalogue) shows its themed wordmark', () => {
  const m = mandate();
  m.group.logo = {
    light: '/images/funding-groups/intersect-0.png',
    dark: '/images/funding-groups/intersect-1.png',
    icon: null,
  };
  const { container } = renderUi(
    <ActionOrigin origin={{ kind: 'linked', proposals: [], mandates: [m] }} />,
  );
  const sources = [...container.querySelectorAll('img')].map((img) =>
    decodeURIComponent(img.getAttribute('src') ?? ''),
  );
  expect(sources).toHaveLength(2);
  expect(sources[0]).toContain('/images/funding-groups/intersect-0.png');
  expect(sources[1]).toContain('/images/funding-groups/intersect-1.png');
});
test('an observed empty award list is stated without an empty list or a View all 0 link', () => {
  const m = mandate();
  m.fundedProposalCount = 0;
  m.fundedProposals = [];
  renderUi(
    <ActionOrigin origin={{ kind: 'linked', proposals: [], mandates: [m] }} />,
  );
  expect(screen.getByText('Awards made under it (0)')).toBeVisible();
  expect(screen.queryByRole('list')).toBeNull();
  expect(screen.queryByRole('link', { name: /View all/ })).toBeNull();
});
test('per-mandate unpublished proposals name the group', () => {
  const m = mandate();
  m.group.fundingModel = 'per-proposal';
  m.fundedProposalCount = null;
  m.fundedProposals = [];
  renderUi(
    <ActionOrigin origin={{ kind: 'linked', proposals: [], mandates: [m] }} />,
  );
  expect(
    screen.getByText(
      'Builder DAO has not published the proposals funded under this mandate.',
    ),
  ).toBeVisible();
});
test('ADA contract bar reuses all five parts and never draws an incomplete denominator', () => {
  const r = treasury();
  r.distribution = {
    mode: 'ada',
    availability: 'measured',
    contracts: [],
    matched: true,
    parts: { paid: 10, scheduled: 5, paused: 2, cancelled: 1 },
    noMatchedContract: { ...measured, value: 4 },
  };
  const { container, unmount } = renderUi(
    <ActionTreasury treasury={r} status="enacted" groupName="DAO" />,
  );
  expect(container.querySelectorAll('[data-bar-part]')).toHaveLength(5);
  expect(
    screen.getByText(/link from this action to the contract was matched/),
  ).toBeVisible();
  unmount();
  r.distribution.noMatchedContract = missing;
  const next = renderUi(
    <ActionTreasury treasury={r} status="enacted" groupName="DAO" />,
  );
  expect(next.container.querySelector('[data-bar-part]')).toBeNull();
  expect(screen.getByText('Not published')).toBeVisible();
});

const tracked = (
  state: NonNullable<NonNullable<ActionCards['treasury']>['tracking']>['state'],
  matches: NonNullable<
    NonNullable<ActionCards['treasury']>['tracking']
  >['matches'] = [],
) =>
  renderUi(
    <ActionTreasury
      treasury={{ ...treasury(), tracking: { state, matches } }}
      status="enacted"
      groupName="Intersect"
    />,
  );
test('#866 lists every matched project once and links the vendor to its entity page', () => {
  const vendor = { slug: 'input-output', name: 'Input Output' };
  tracked('project', [
    { instanceId: 'a', projectId: 'CTW-26-0005', vendor },
    { instanceId: 'a', projectId: 'CTW-26-0005-2of2', vendor },
  ]);
  const projects = screen.getByRole('list', {
    name: 'Matched by 1694.io to these vendor projects',
  });
  expect(
    within(projects)
      .getAllByRole('listitem')
      .map((item) => item.textContent),
  ).toEqual(['CTW-26-0005', 'CTW-26-0005-2of2']);
  expect(screen.getByText(/^Vendor:/)).toHaveTextContent(
    /^Vendor: Input Output$/,
  );
  expect(screen.getByRole('link', { name: 'Input Output' })).toHaveAttribute(
    'href',
    expect.stringMatching(/\/cardano-treasury-funded-entities\/input-output$/),
  );
});
test.each([
  ['contract', /Tracked at contract level/],
  ['wallet', /Paid to an ordinary wallet/],
  ['unmatched', /This does not mean that nothing was paid/],
] as const)('#866 states %s tracking without a project list', (state, text) => {
  tracked(state, [{ instanceId: null, projectId: null, vendor: null }]);
  expect(screen.getByText(text)).toBeVisible();
  expect(screen.queryByRole('list', { name: text })).toBeNull();
});
