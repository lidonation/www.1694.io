import fs from 'node:fs';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { mandateActionField } from '@/lib/mandateAction';
import { MandateActionCard } from '@/components/budget/MandateActionCard';
import { mandate } from '../fixtures/mandate';
import { expectNoAxeViolations, renderUi } from './ui/helpers';
import { externalConfig } from '@/lib/external/config';
import { resetPreferences, setPreference } from '@/lib/preferences/store';

vi.mock('@/navigation', () => ({
  Link: ({ children, ...props }: React.ComponentProps<'a'>) => (
    <a {...props}>{children}</a>
  ),
}));
const originalGate = externalConfig.internalPageAvailable;
beforeEach(() => {
  resetPreferences();
  externalConfig.internalPageAvailable = true;
});
afterEach(() => {
  externalConfig.internalPageAvailable = originalGate;
  resetPreferences();
});

for (const compact of [true, false]) {
  test(`absent mandate leaves no DOM, compact=${compact}`, () => {
    const { container } = renderUi(
      <MandateActionCard mandate={null} compact={compact} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
  for (const theme of ['light', 'dark'])
    test(`shared card outline and axe ${theme}, compact=${compact}`, async () => {
      const { container } = renderUi(
        <div data-theme={theme}>
          <MandateActionCard mandate={mandate} compact={compact} />
        </div>,
      );
      expect(
        container.querySelector('.governance-reference'),
      ).toBeInTheDocument();
      expect(
        screen.getAllByRole('heading').map((n) => [n.tagName, n.textContent]),
      ).toEqual([['H2', 'Mandate action']]);
      expect(screen.getByText('The on-chain mandate title').tagName).toBe('P');
      expect(screen.queryByText(/This DRep did not vote/)).toBeNull();
      expect(screen.getByText('Info action')).toBeInTheDocument();
      expect(screen.getByText('Expired')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Copy/ })).toBeInTheDocument();
      expect(
        screen.getByText(
          'An info action is not enacted. The vote is a signal.',
        ),
      ).toBeInTheDocument();
      if (compact)
        expect(container.querySelector('[data-tally-bar]')).toBeNull();
      else {
        expect(container.querySelectorAll('[data-tally-bar]')).toHaveLength(3);
        expect(
          screen.getByText(/Stake which did not vote counts as No/),
        ).toHaveTextContent('123 Yes');
        expect(
          screen.getByText(/Stake which did not vote counts as No/),
        ).toHaveTextContent('45 No');
        expect(
          screen.getByText(/Stake which did not vote counts as No/),
        ).toHaveTextContent('6 Abstain');
        expect(screen.getByText('Submitted')).toBeInTheDocument();
        expect(screen.getByText('Ended')).toBeInTheDocument();
      }
      await expectNoAxeViolations(container);
    });
  test.each(['1694', 'govtool', 'adastat'] as const)(
    `real builder preference %s, compact=${compact}`,
    (view) => {
      setPreference('governanceActionView', view);
      renderUi(<MandateActionCard mandate={mandate} compact={compact} />);
      const links = screen.getAllByRole('link');
      expect(links).toHaveLength(view === '1694' ? 1 : 2);
      expect(links[0]).toHaveTextContent('View the action');
      expect(links[0]).toHaveAccessibleName(
        'View the action: The on-chain mandate title',
      );
      expect(links[0]).not.toHaveAttribute('target');
      expect(links[0].getAttribute('href')).toContain(
        '/cardano-governance-actions/',
      );
      if (view !== '1694') {
        expect(links[1]).toHaveTextContent(
          view === 'govtool' ? 'Open on GovTool' : 'Open on AdaStat',
        );
        // The external mark is the link's own icon; the copy adds no second arrow.
        expect(links[1].textContent).not.toContain('\u2197');
      }
    },
  );
}

test('treasury has no stake pool bar even if upstream mistakenly sends one', () => {
  const { container } = renderUi(
    <MandateActionCard
      mandate={{
        ...mandate,
        action: {
          ...mandate.action,
          governanceType: 'treasury_withdrawals',
          status: 'enacted',
          enactedEpoch: 577,
          withdrawalTotalLovelace: '12000000000000',
        },
      }}
    />,
  );
  expect(
    screen.getByText('Stake pools do not vote on treasury withdrawals.'),
  ).toBeInTheDocument();
  expect(container.querySelectorAll('[data-tally-bar]')).toHaveLength(2);
  expect(container.querySelectorAll('[data-tally-threshold]')).toHaveLength(2);
  expect(screen.getByText(/Enacted in epoch 577/)).toHaveTextContent(
    /12,000,000/,
  );
});

test('unenacted treasury shows the requested amount, never a withdrawal that did not happen', () => {
  renderUi(
    <MandateActionCard
      mandate={{
        ...mandate,
        action: {
          ...mandate.action,
          governanceType: 'treasury_withdrawals',
          status: 'expired',
          enactedEpoch: null,
          withdrawalTotalLovelace: '12000000000000',
        },
      }}
    />,
  );
  expect(screen.getByText('Amount requested')).toBeInTheDocument();
  expect(screen.queryByText(/withdrawn/i)).toBeNull();
});

test('a boundary-marked unreadable mandate shows the isolated warning', () => {
  renderUi(<MandateActionCard mandate={{ availability: 'unreadable' }} />);
  expect(
    screen.getByRole('heading', { name: 'Mandate action' }),
  ).toBeInTheDocument();
  expect(
    screen.getByText(/mandate action record could not be read/),
  ).toBeInTheDocument();
});

test('a mandate the gateway could not read shows the same isolated warning, never zero figures', () => {
  renderUi(
    <MandateActionCard
      mandate={mandateActionField.parse({
        availability: 'unavailable',
        id: 'gov_action1x',
        reason: 'The Cardano gateway could not read this action.',
      })}
    />,
  );
  expect(
    screen.getByText(/mandate action record could not be read/),
  ).toBeInTheDocument();
  expect(screen.queryByText(/₳\s*0\b/)).not.toBeInTheDocument();
});

test('gate off preserves builder external stand-ins, with no dead internal link', () => {
  externalConfig.internalPageAvailable = false;
  renderUi(<MandateActionCard mandate={mandate} compact />);
  const links = screen.getAllByRole('link');
  expect(links.every((n) => !n.getAttribute('href')?.startsWith('/'))).toBe(
    true,
  );
  expect(links).toHaveLength(2);
});

test('open voting links to the action in the Voting Center before the reference links', () => {
  renderUi(
    <MandateActionCard
      mandate={{ ...mandate, action: { ...mandate.action, status: 'voting' } }}
      compact
    />,
  );
  const link = screen.getByRole('link', { name: 'Open in the Voting Center' });
  expect(link).toHaveAttribute(
    'href',
    expect.stringMatching(/^\/voting-center\/actions\/gov_action1/),
  );
  expect(screen.getAllByRole('link')[0]).toBe(link);
});

test.each([
  [612, 'Voting open until epoch 612'],
  [null, 'Voting open'],
])(
  'open mandate status names its closing epoch when known (%s)',
  (expirationEpoch, words) => {
    renderUi(
      <MandateActionCard
        mandate={{
          ...mandate,
          action: { ...mandate.action, status: 'voting', expirationEpoch },
        }}
        compact
      />,
    );
    expect(screen.getByText(words)).toBeVisible();
    expect(document.body.textContent).not.toContain('{epoch}');
  },
);

test.each(['1694', 'govtool', 'adastat'] as const)(
  'unindexed mandate retains ID and warning without offering an action link (%s)',
  (view) => {
    setPreference('governanceActionView', view);
    const { container } = renderUi(
      <MandateActionCard
        mandate={{
          availability: 'not imported',
          id: mandate.action.id,
          reason: 'Not indexed',
        }}
      />,
    );
    expect(
      screen.getByRole('heading', { name: 'Mandate action' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/mandate action has not been imported/i),
    ).toBeInTheDocument();
    expect(container.querySelector('[data-tally-bar]')).toBeNull();
    expect(screen.getByRole('button', { name: /Copy/ })).toBeInTheDocument();
    expect(screen.queryAllByRole('link')).toHaveLength(0);
  },
);

test('partial title, tally and dates remain explicit, never zero or blank headings', () => {
  renderUi(
    <MandateActionCard
      mandate={{
        ...mandate,
        action: {
          ...mandate.action,
          title: null,
          tallies: [],
          lifecycle: undefined,
        },
      }}
    />,
  );
  expect(screen.getByText('Title unavailable')).toBeInTheDocument();
  expect(screen.getAllByText(/Date unavailable/)).toHaveLength(2);
  expect(screen.queryByText(/0 Yes/)).toBeNull();
  expect(screen.getByText(/Votes cast unavailable/)).toBeInTheDocument();
});

test('mandate implementation adds no hand-built explorer URLs', () => {
  const source =
    fs.readFileSync('src/components/budget/MandateActionCard.tsx', 'utf8') +
    fs.readFileSync('src/lib/mandateAction.ts', 'utf8');
  expect(source).not.toMatch(
    /https?:\/\/[^\s'"`]*(?:gov\.tools|adastat|cardanoscan|cexplorer)/,
  );
});
