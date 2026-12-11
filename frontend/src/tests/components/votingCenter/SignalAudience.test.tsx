import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { expect, test } from 'vitest';
import type { GovernanceSession } from '@/auth/governanceSession';
import {
  PrivateNotePoolLine,
  SignalAudience,
} from '@/components/votingCenter/SignalAudience';
import messages from '../../../../messages/en.json';
import { expectNoAxeViolations } from '../ui/helpers';

const drepId = 'drep1yfixture';
const pool = {
  id: 'pool1pu5jlj4q9w9jlxeu370a3c9myx47md5j5m2str0naunn2q3lkdy',
  name: 'Ada Pool Party',
  ticker: 'PARTY',
};
const delegator = (extra: Partial<GovernanceSession>): GovernanceSession => ({
  role: 'delegator',
  credential: 'stake_test1fixture',
  expiresAt: '2026-12-11T12:00:00Z',
  delegatedTo: drepId,
  drepName: 'Kijani Governance',
  pool: null,
  ...extra,
});
const mount = (ui: React.ReactElement) =>
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      {ui}
    </NextIntlClientProvider>,
  );

test('names the DRep and the pool, and says the one answer counts in three places', async () => {
  const { container } = mount(<SignalAudience session={delegator({ pool })} />);
  expect(
    screen.getByText(
      'Your signal is shown to your DRep, Kijani Governance, and your pool, PARTY.',
    ),
  ).toBeVisible();
  expect(
    screen.getByText(
      'You answer once per action. The one answer counts for your DRep, for your pool and in network sentiment.',
    ),
  ).toBeVisible();
  await expectNoAxeViolations(container);
});

test('names the DRep only when the wallet is not staked with a pool', () => {
  mount(<SignalAudience session={delegator({ pool: null })} />);
  expect(
    screen.getByText('Your signal is shown to your DRep, Kijani Governance.'),
  ).toBeVisible();
  expect(
    screen.getByText(
      'You answer once per action. The one answer counts for your DRep and in network sentiment. Your wallet is not staked with a pool.',
    ),
  ).toBeVisible();
  expect(screen.queryByText(/your pool/)).not.toBeInTheDocument();
});

test.each([
  [{ ...pool, ticker: null }, 'Ada Pool Party'],
  [{ ...pool, ticker: null, name: null }, pool.id],
])('names a pool without a ticker by its name, then its ID', (named, label) => {
  mount(
    <SignalAudience session={delegator({ pool: named, drepName: null })} />,
  );
  expect(
    screen.getByText(
      `Your signal is shown to your DRep, ${drepId}, and your pool, ${label}.`,
    ),
  ).toBeVisible();
});

test('shows nothing for a DRep session', () => {
  const { container } = mount(
    <SignalAudience
      session={{
        role: 'drep',
        credential: drepId,
        expiresAt: '2026-12-11T12:00:00Z',
      }}
    />,
  );
  expect(container).toBeEmptyDOMElement();
});

test('the note for the DRep only names the pool only when there is one', () => {
  const { container, rerender } = mount(<PrivateNotePoolLine pool={pool} />);
  expect(container).toHaveTextContent(
    'Your pool, PARTY, sees your answer and not this note.',
  );
  rerender(
    <NextIntlClientProvider locale="en" messages={messages}>
      <PrivateNotePoolLine pool={null} />
    </NextIntlClientProvider>,
  );
  expect(container).toBeEmptyDOMElement();
});
