import { render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, expect, test, vi } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { CycleProposalCard } from '@/components/molecules/CycleProposalCard';
import { ProposalCardList } from '@/components/budget/ProposalCardList';
import { ProposalGridSkeleton } from '@/components/ui/ShapedLoader';
import { externalConfig } from '@/lib/external/config';
import { CONFIGURED_NETWORK } from '@/constants/urls';
import type {
  CycleProposal,
  ProposalCardContext,
  CardPoll,
} from '@/services/requests/getActionsProposals';
import { renderUi, expectNoAxeViolations } from '../ui/helpers';
import en from '../../../../messages/en.json';
import de from '../../../../messages/de.json';
import { updatePreferences, resetPreferences } from '@/lib/preferences/store';

const cardMessages = en.proposalCards;

vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  usePathname: () => '/en/cardano-governance-proposals',
}));
const originalGate = externalConfig.internalPageAvailable;
afterEach(() => {
  resetPreferences();
  externalConfig.internalPageAvailable = originalGate;
});
export const context: ProposalCardContext = {
  groupName: 'Intersect',
  cycleLabel: 'Round 1',
  cycleState: 'closed',
  mechanism: 'drep-poll',
  hasAwardReports: false,
  programmeRecord: null,
};
const figure = (value: number) => ({
  availability: 'measured' as const,
  value,
  unit: 'ADA' as const,
  source: {
    name: 'Chain ledger',
    url: 'https://example.com/chain',
    readAt: '2026-11-19',
  },
  mark: 'matched',
  note: 'Read from chain.',
});
export const row: CycleProposal = {
  id: 'proposal-one',
  kind: 'proposal',
  title: 'A proposer’s original title',
  group: 'intersect',
  cycle: 'round-1',
  status: {
    key: 'anything',
    label: 'Words supplied by this group',
    mark: 'reported',
    note: 'Group step',
  },
  vendor: null,
  requested: figure(100),
  awarded: figure(90),
  paid: figure(45),
  action: {
    id: `${'a'.repeat(64)}#0`,
    shortId: 'aaaa…#0',
    network: CONFIGURED_NETWORK,
    // The list API returns ledger names and lifecycle keys, not words.
    type: 'TreasuryWithdrawals',
    status: 'enacted',
    drepYesShare: 71.4,
  },
  recipientAddress: null,
  distributionTransaction: null,
  poll: { yesShare: 91, responses: 8 },
};
const poll: CardPoll = {
  state: 'final',
  yesShare: '81.25',
  noShare: '12.5',
  responses: 8,
};
function card(
  proposal = row,
  scope = context,
  result: CardPoll | undefined = poll,
) {
  return renderUi(
    <CycleProposalCard proposal={proposal} context={scope} poll={result} />,
  );
}
test('row status words, h3 title, omitted unknown vendor and one named proposal destination', () => {
  const { container } = card();
  expect(screen.getByText(row.status.label)).toBeVisible();
  expect(screen.queryByText('Not on chain')).toBeNull();
  expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent(
    row.title,
  );
  expect(screen.queryByText(/Vendor:/)).not.toBeInTheDocument();
  const link = screen.getByRole('link', {
    name: `View proposal: ${row.title}`,
  });
  expect(link.getAttribute('href')).toContain(
    '/en/cardano-governance-proposals/proposal-one?group=intersect&cycle=round-1',
  );
  expect(container.querySelector('a a')).toBeNull();
  expect(screen.getByRole('article')).toHaveAccessibleName(row.title);
});
test.each(['Milestone payments in progress', 'Funded', 'Contract completed'])(
  'status %s comes entirely from the row',
  (label) => {
    card({ ...row, status: { ...row.status, label } });
    expect(screen.getByText(label)).toBeVisible();
  },
);
test.runIf(CONFIGURED_NETWORK === 'preview')(
  'legacy untagged mainnet action is not linked on Preview',
  () => {
    card({ ...row, action: { ...row.action!, network: undefined } });
    expect(
      within(screen.getByTestId('onchain-line')).queryByRole('link'),
    ).toBeNull();
  },
);
test.each(['1694', 'govtool', 'adastat'] as const)(
  'keeps wrong-network action evidence without a link (%s)',
  (view) => {
    updatePreferences({ governanceActionView: view });
    card({
      ...row,
      action: {
        ...row.action!,
        network: CONFIGURED_NETWORK === 'preview' ? 'mainnet' : 'preview',
      },
    });
    const line = within(screen.getByTestId('onchain-line'));
    expect(line.queryByRole('link')).not.toBeInTheDocument();
    expect(line.getByText(/aaaa…#0/)).toBeVisible();
    expect(screen.getByRole('link', { name: /View proposal/ })).toBeVisible();
  },
);
test.each([
  ['en', en],
  ['de', de],
] as const)(
  'action type and status read as words, never raw API values (%s)',
  (locale, messages) => {
    externalConfig.internalPageAvailable = true;
    updatePreferences({ governanceActionView: '1694' });
    render(
      <NextIntlClientProvider locale={locale} messages={messages}>
        <CycleProposalCard proposal={row} context={context} poll={poll} />
      </NextIntlClientProvider>,
    );
    const line = screen.getByTestId('onchain-line');
    const { type, status } = messages.governanceReference;
    expect(line).toHaveTextContent(
      messages.proposalCards.actionInternal
        .replace('{type}', type.treasury_withdrawals)
        .replace('{status}', status.enacted),
    );
    expect(line.textContent).not.toMatch(/TreasuryWithdrawals|enacted/);
  },
);
test.each([
  ['voting', 'On chain · Treasury withdrawal · Voting open'],
  ['voting_open', 'On chain · Treasury withdrawal · Voting open'],
  ['expired', 'On chain · Treasury withdrawal · Expired'],
  ['ratified', 'On chain · Treasury withdrawal · Ratified'],
  ['dropped', 'On chain · Treasury withdrawal · Dropped'],
  ['somethingNew', 'On chain · Treasury withdrawal · Status unknown'],
])('API status %s reads as words', (status, words) => {
  externalConfig.internalPageAvailable = true;
  updatePreferences({ governanceActionView: '1694' });
  card({ ...row, action: { ...row.action!, status } });
  expect(screen.getByTestId('onchain-line')).toHaveTextContent(words);
});
test.each([
  ['InfoAction', 'Info action'],
  ['ParameterChange', 'Parameter change'],
  ['SomethingNew', 'Type unknown'],
])(
  'API type %s reads as words, also on an external hand-off',
  (type, words) => {
    externalConfig.internalPageAvailable = true;
    updatePreferences({ governanceActionView: 'govtool' });
    card({ ...row, action: { ...row.action!, type } });
    const link = within(screen.getByTestId('onchain-line')).getByRole('link');
    expect(link).toHaveTextContent(`On chain · ${words} · `);
    expect(link.textContent).not.toContain(type);
  },
);
test.each(['1694', 'govtool', 'adastat'] as const)(
  'one action link for %s preference',
  (view) => {
    externalConfig.internalPageAvailable = true;
    updatePreferences({ governanceActionView: view });
    const { container } = card();
    const action = within(screen.getByTestId('onchain-line')).getAllByRole(
      'link',
    );
    expect(action).toHaveLength(1);
    expect(action[0].getAttribute('href')).toContain(
      view === '1694'
        ? '/cardano-governance-actions/gov_action1'
        : view === 'govtool'
          ? 'gov.tools'
          : 'adastat.net',
    );
    if (view === '1694') {
      expect(action[0]).toHaveTextContent('View the action');
      expect(action[0]).toHaveAccessibleName(
        'View the action: Title unavailable',
      );
      expect(action[0]).not.toHaveAttribute('target');
    }
    if (view !== '1694')
      expect(action[0]).toHaveAttribute('rel', 'noopener noreferrer');
    expect(
      container.querySelectorAll(
        'a[href*="governance_actions"], a[href*="governances"], a[href*="cardano-governance-actions"]',
      ),
    ).toHaveLength(1);
  },
);
test('disabled internal action page uses the shared external fallback; unlinked has a different icon and no action link', () => {
  externalConfig.internalPageAvailable = false;
  const first = card();
  expect(
    within(screen.getByTestId('onchain-line'))
      .getByRole('link')
      .getAttribute('href'),
  ).toContain('gov.tools');
  first.unmount();
  card({ ...row, action: null });
  expect(screen.getByText('Not on chain')).toBeVisible();
  expect(
    within(screen.getByTestId('onchain-line')).queryByRole('link'),
  ).toBeNull();
  expect(
    screen
      .getByTestId('onchain-line')
      .querySelector('[data-chain-icon="unlinked"]'),
  ).not.toBeNull();
});
test('known paid and awarded are both named and progress is accurate, including true zero', () => {
  const first = card();
  expect(
    screen.getByRole('progressbar', { name: 'Paid of awarded' }),
  ).toHaveAttribute('aria-valuenow', '50');
  expect(screen.getByText('Paid')).toBeVisible();
  expect(screen.getByText('Awarded')).toBeVisible();
  first.unmount();
  card({ ...row, paid: figure(0) });
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
});
test('unpublished is a stub, not zero; non-ratified is explicit', () => {
  const first = card({
    ...row,
    paid: { availability: 'not published', reason: 'No payments published' },
  });
  expect(screen.getByText('Not published')).toBeVisible();
  expect(screen.queryByRole('progressbar')).toBeNull();
  first.unmount();
  card({
    ...row,
    awarded: figure(0),
    action: { ...row.action!, status: 'expired' },
  });
  expect(screen.getByText('Nothing was awarded')).toBeVisible();
  expect(screen.queryByRole('progressbar')).toBeNull();
});
test('poll uses both API shares unchanged, never 100 minus yes; pending suppresses even accidentally supplied shares', () => {
  const first = card();
  expect(screen.getByText('Yes 81.25%')).toBeVisible();
  expect(screen.getByText('No 12.5%')).toBeVisible();
  expect(screen.queryByText(/18.75/)).toBeNull();
  first.unmount();
  card(row, context, { ...poll, state: 'pending' });
  expect(screen.getByText('Final shares pending')).toBeVisible();
  expect(screen.getByText('8 DReps responded')).toBeVisible();
  expect(screen.queryByText(/81.25/)).toBeNull();
});
test.each(['dao-member-vote', 'committee', 'operating-group'] as const)(
  'mechanism %s excludes poll even if a result is supplied',
  (mechanism) => {
    card(row, { ...context, mechanism });
    expect(screen.queryByTestId('poll-result')).toBeNull();
    expect(
      screen.queryByText(/poll open|You responded|Final shares pending/i),
    ).toBeNull();
  },
);
test('open poll and signed-in response; withdrawal shows no response, not a stale Yes', () => {
  const first = card(
    row,
    { ...context, cycleState: 'open' },
    { ...poll, state: 'live', ownResponse: 'yes' },
  );
  expect(screen.getByText('Poll open')).toBeVisible();
  expect(screen.getByText('You responded Yes')).toBeVisible();
  first.unmount();
  card(
    row,
    { ...context, cycleState: 'open' },
    { ...poll, state: 'live', ownResponse: null },
  );
  expect(screen.getByText('You have not responded')).toBeVisible();
});
test('award uses short address, distribution date, one chain amount and recipient-name stub', () => {
  card(
    {
      ...row,
      kind: 'award',
      group: 'cardano-builder-dao',
      action: null,
      recipientAddress: 'addr1' + 'x'.repeat(80),
      requested: figure(10),
      awarded: figure(10),
      paid: figure(10),
      distributionTransaction: 'b'.repeat(64),
      distributionDate: '2025-09-29',
    },
    {
      ...context,
      groupName: 'Cardano Builder DAO',
      mechanism: 'dao-member-vote',
    },
  );
  expect(
    screen.getByText(/On chain through the group's lump-sum action/),
  ).toBeVisible();
  expect(screen.getByText(/Paid in the Round 1 transaction/)).toBeVisible();
  expect(screen.getByText('Not imported yet')).toBeVisible();
  expect(screen.queryByRole('progressbar')).toBeNull();
  expect(screen.getByText(/addr1x.*…/)).toBeVisible();
});
test('DAO list explanation and source figures react to award report presence', () => {
  const award = {
    ...row,
    kind: 'award' as const,
    group: 'cardano-builder-dao',
    action: null,
  };
  const scope: ProposalCardContext = {
    ...context,
    groupName: 'Cardano Builder DAO',
    mechanism: 'dao-member-vote',
  };
  const first = renderUi(
    <ProposalCardList proposals={[award]} context={scope} />,
  );
  expect(
    screen.getByText(/The group publishes no figure for a single award/),
  ).toBeVisible();
  first.unmount();
  renderUi(
    <ProposalCardList
      proposals={[
        {
          ...award,
          reportedFigures: {
            awarded: {
              ...figure(95),
              availability: 'reported',
              source: { ...figure(95).source, name: 'DAO own report' },
            },
          },
        },
      ]}
      context={{ ...scope, hasAwardReports: true }}
    />,
  );
  expect(
    screen.queryByText(/The group publishes no figure for a single award/),
  ).toBeNull();
  expect(screen.getByText(/DAO own report/)).toBeVisible();
});
test('cards and their placeholders stand one, then at most two, to a row', () => {
  const list = renderUi(
    <ProposalCardList proposals={[row]} context={context} />,
  ).container.querySelector('ul');
  const placeholder = renderUi(
    <ProposalGridSkeleton />,
  ).container.querySelector('[data-loading-slot="proposal-grid"]');
  for (const grid of [list, placeholder])
    expect(grid?.className.match(/\S*grid-cols-\S+/g)?.sort()).toEqual([
      'grid-cols-1',
      'tablet:grid-cols-2',
    ]);
});
test('an operating group without records is one programme panel with stub and programme record', () => {
  const { container } = renderUi(
    <ProposalCardList
      proposals={[]}
      context={{
        ...context,
        groupName: 'AlphaGrowth',
        mechanism: 'operating-group',
        programmeRecord: {
          label: 'Cardano PRIME',
          url: 'https://alphagrowth.io/cardano-prime/',
        },
      }}
    />,
  );
  expect(
    screen.getByText('AlphaGrowth has published no awards.'),
  ).toBeVisible();
  expect(screen.getByRole('link', { name: /Cardano PRIME/ })).toHaveAttribute(
    'href',
    'https://alphagrowth.io/cardano-prime/',
  );
  expect(container.querySelector('ul')).toBeNull();
  expect(screen.getAllByRole('article')).toHaveLength(1);
});
test('the programme panel follows the registry mechanism and group name, not a slug', () => {
  renderUi(
    <ProposalCardList
      proposals={[]}
      context={{
        ...context,
        groupName: 'Renamed operating group',
        mechanism: 'operating-group',
      }}
    />,
  );
  expect(
    screen.getByText('Renamed operating group has published no awards.'),
  ).toBeVisible();
  expect(screen.getByText('Programme record not imported.')).toBeVisible();
});
test('award recipient and distribution sentences are whole translated messages', () => {
  card(
    {
      ...row,
      kind: 'award',
      action: null,
      recipientAddress: 'addr1' + 'x'.repeat(90),
      distributionDate: '2025-09-29',
    },
    { ...context, mechanism: 'dao-member-vote' },
  );
  expect(screen.getByText(/^Recipient: addr1x{9}…x{8}$/)).toBeVisible();
  const sentence = screen.getByText(/^Paid in the Round 1 transaction,/);
  expect(sentence.textContent).toMatch(/2025.*\.$/);
  expect(cardMessages.distribution).toMatch(/<date><\/date>\.$/);
  expect(cardMessages.actionInternal).toContain('{type}');
});
test('every message file avoids board-only research wording', () => {
  for (const name of readdirSync('messages').filter((name) =>
    name.endsWith('.json'),
  ))
    expect(readFileSync(`messages/${name}`, 'utf8'), name).not.toMatch(
      /the research/i,
    );
});
test.each(['proposal', 'award', 'programme'] as const)(
  'axe: %s form has no nested link or unnamed graphic',
  async (kind) => {
    const { container } = card(
      { ...row, kind, action: kind === 'award' ? null : row.action },
      kind === 'award' ? { ...context, mechanism: 'dao-member-vote' } : context,
    );
    expect(container.querySelector('a a')).toBeNull();
    await expectNoAxeViolations(container);
  },
);

test('an award with no imported distribution date says so without inventing a date', () => {
  card(
    { ...row, kind: 'award', action: null },
    { ...context, mechanism: 'dao-member-vote' },
  );
  expect(screen.getByText('Distribution date not imported.')).toBeVisible();
  expect(screen.queryByText('Not on chain')).toBeNull();
});

test('singular proposal figure links go to its profile, not a claim or wallet page', () => {
  const missing = {
    availability: 'not published' as const,
    reason: 'No report',
  };
  renderUi(
    <CycleProposalCard
      proposal={{ ...row, requested: missing, awarded: missing, paid: missing }}
      context={context}
      entity={{ slug: 'kijani-labs', name: 'Kijani Labs', status: 'claimed' }}
    />,
  );
  expect(
    screen.getAllByRole('link', { name: 'View profile of Kijani Labs' }),
  ).toHaveLength(3);
  for (const link of screen.getAllByRole('link', {
    name: 'View profile of Kijani Labs',
  }))
    expect(link).toHaveAttribute(
      'href',
      '/en/cardano-treasury-funded-entities/kijani-labs',
    );
  expect(
    screen.queryByRole('link', { name: 'Link a wallet for transparency' }),
  ).toBeNull();
});

const vendor = {
  value: 'Cyber Castellum LLC',
  source: figure(0).source,
  mark: 'reported',
  note: 'Named in the payment record.',
};

test('a vendor with an entity is a chip with its logo that links to its page', async () => {
  const logo = '/images/funding-groups/cyber-castellum-0.png';
  const { container } = card({
    ...row,
    vendor,
    entity: {
      slug: 'cyber-castellum',
      name: 'Cyber Castellum',
      status: 'unclaimed',
      logo: { light: logo, dark: logo, icon: null, permission: 'Approved' },
      tie: { basis: 'public_record', recordedOn: '2026-12-28' },
    },
  });
  const chip = screen.getByRole('link', { name: 'Cyber Castellum LLC' });
  expect(chip.getAttribute('href')).toContain('/cyber-castellum');
  expect(chip.querySelector('img')).toHaveAttribute('src', logo);
  expect(chip.closest('p')).toHaveTextContent('Vendor: Cyber Castellum LLC');
  await expectNoAxeViolations(container);
});

test('a vendor without an entity stays plain text', () => {
  card({ ...row, vendor, entity: null });
  expect(screen.getByText('Vendor: Cyber Castellum LLC')).toBeVisible();
  expect(screen.queryByRole('link', { name: /Cyber Castellum/ })).toBeNull();
});
