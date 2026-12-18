import { handles } from '../utils/visibleHandleMock';
import { screen, within } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { ActionTreasury } from '@/components/governance/GovernanceActionFunding';
import { ActionIdentity } from '@/components/governance/GovernanceActionIdentity';
import { LinkedWallet } from '@/components/entities/LinkedWallet';
import { governanceActionDetailRecord } from '@/services/requests/governanceActionDetail.contract';
import action from '../../../cypress/fixtures/governance-action-route.json';
import { renderUi } from './ui/helpers';

vi.mock('@/hooks/usePreferences', () => ({
  usePreferences: () => ({
    preferences: {
      adaAmounts: 'short',
      dates: 'date',
      explorer: 'cardanoscan',
      governanceActionView: '1694',
    },
  }),
}));

const treasury = () => ({
  withdrawals: ['a', 'b'].map((c) => ({
    address: `stake1${c.repeat(53)}`,
    amountLovelace: '1000000',
    isScript: false,
  })),
  withdrawalsAvailability: 'measured' as const,
  awarded: { availability: 'measured' as const, amountLovelace: '2000000' },
  distributed: { availability: 'not published' as const, reason: 'None' },
  returned: { availability: 'not published' as const, reason: 'None' },
  distribution: null,
});

const stake = 'stake1uxmsp56yqhm2eqg0fk3e6ud3cfxr57nj98ysfqqyqlycnzcc5xe6x';
const wallet = {
  stakeAddress: stake,
  action: { title: 'Tooling grant', href: '/cardano-governance-actions/x' },
  method: 'signed-message' as const,
  provedAt: '2026-11-20',
  otherActions: 0,
};

/** The chip, when shown, comes before the address and never replaces it. */
function expectChipBefore(handle: string, address: string) {
  const chip = screen.getByText(`ADA Handle ${handle}`).closest('[title]')!;
  const value = screen.getByText(address);
  expect(
    chip.compareDocumentPosition(value) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(value).toBeVisible();
}

test('treasury recipients show a matching handle before the copyable address; a failed lookup changes nothing', () => {
  const r = treasury();
  const [first, second] = r.withdrawals;
  handles.lookup.mockImplementation((id) =>
    id === first.address ? 'builder' : undefined,
  );
  renderUi(<ActionTreasury treasury={r} status="enacted" groupName="DAO" />);
  expectChipBefore('$builder', first.address);
  expect(
    screen.getByRole('button', { name: `Copy ${first.address}` }),
  ).toBeInTheDocument();
  expect(screen.getAllByText(/ADA Handle/)).toHaveLength(1);
  const plain = screen.getByText(second.address).closest('li')!;
  expect(within(plain).queryByText(/ADA Handle/)).toBeNull();
  expect(
    within(plain).getByRole('button', { name: `Copy ${second.address}` }),
  ).toBeInTheDocument();
});

test('the deposit-return address shows its handle first and still copies the full address', () => {
  const r = governanceActionDetailRecord.parse(structuredClone(action.record));
  r.identity.depositReturnAddress = stake;
  handles.lookup.mockImplementation((id) =>
    id === stake ? 'proposer' : undefined,
  );
  renderUi(<ActionIdentity record={r} />);
  expectChipBefore('$proposer', stake);
  expect(
    screen.getByRole('button', { name: 'Copy Deposit return address' }),
  ).toBeInTheDocument();
  // Only the return address is looked up, never the action or anchor values.
  expect(
    new Set(handles.lookup.mock.calls.map(([id]) => id).filter(Boolean)),
  ).toEqual(new Set([stake]));
});

test('a linked wallet shows its handle in public and manager views, keeping proof status and copy', () => {
  handles.lookup.mockReturnValue('kijani');
  renderUi(<LinkedWallet {...wallet} showHandle />);
  expectChipBefore('$kijani', 'stake1uxms…c5xe6x');
});

test('a linked wallet inside signing, proof or review never looks a handle up', () => {
  handles.lookup.mockImplementation((id) => (id ? 'kijani' : undefined));
  const { container } = renderUi(<LinkedWallet {...wallet} />);
  expect(screen.queryByText(/ADA Handle/)).toBeNull();
  // No reserved chip box either: these flows keep their layout unchanged.
  expect(container.querySelector('[data-handle-slot]')).toBeNull();
  expect(
    handles.lookup.mock.calls.every(([id]) => id === null || id === undefined),
  ).toBe(true);
});
