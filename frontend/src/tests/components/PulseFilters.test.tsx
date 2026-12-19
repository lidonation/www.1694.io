import { fireEvent, screen, waitFor } from '@testing-library/react';
import { expect, test, vi, beforeEach } from 'vitest';
import { createAgent } from '@ui-sdk/react/agent';
import { PulseFiltersControls } from '@/components/pulse/PulseFiltersControls';
import { renderUi, expectNoAxeViolations } from './ui/helpers';
const search = vi.hoisted(() => vi.fn());
const resolveHandle = vi.hoisted(() => vi.fn());
const handlesOn = vi.hoisted(() => ({ value: false }));
vi.mock('@/services/requests/pulseSelections', () => ({
  searchPulseSelections: search,
}));
vi.mock('@/services/requests/getHandleResolution', () => ({
  getHandleResolution: resolveHandle,
}));
vi.mock('@/lib/adaHandleSwitch', () => ({
  adaHandlesEnabled: () => handlesOn.value,
}));
const change = vi.fn(),
  announce = vi.fn();
const show = (
  filters = {},
  selections: { kind: 'drep' | 'action'; id: string; label: string }[] = [],
) =>
  renderUi(
    <main>
      <PulseFiltersControls
        filters={filters}
        selections={selections}
        onChange={change}
        announce={announce}
        expanded
        onExpandedChange={() => {}}
      />
    </main>,
  );
beforeEach(() => {
  vi.clearAllMocks();
  handlesOn.value = false;
  search.mockResolvedValue([]);
  history.replaceState(null, '', '/pulse?at=old');
});
test('last Show chip stays selected and explains why', () => {
  show({ category: 'va' });
  fireEvent.click(screen.getByRole('button', { name: 'Votes' }));
  expect(change).not.toHaveBeenCalled();
  expect(announce).toHaveBeenCalledWith(
    'Keep at least one kind of activity on.',
  );
});
test('type/action locks visibly-off non-vote chips with their explanation', async () => {
  const { container } = show({ type: 'info_action', category: 'va' });
  for (const name of ['Delegations', 'Notes']) {
    const chip = screen.getByRole('button', { name });
    expect(chip).toHaveAttribute('aria-disabled', 'true');
    expect(chip).toHaveAttribute('aria-pressed', 'false');
    expect(chip).toHaveAccessibleDescription(
      'Delegations and notes do not belong to a governance action, so only votes are shown.',
    );
    fireEvent.click(chip);
  }
  expect(change).not.toHaveBeenCalled();
  await expectNoAxeViolations(container);
});
test('unmatched text never changes filters and says so', async () => {
  show();
  fireEvent.change(
    screen.getByRole('combobox', { name: 'One DRep or one governance action' }),
    { target: { value: 'no match' } },
  );
  await waitFor(() => expect(search).toHaveBeenCalled());
  expect(
    await screen.findByText('No matches. The filters have not changed.'),
  ).toBeVisible();
  expect(change).not.toHaveBeenCalled();
});
test('agent can choose an action type and use Clear all filters', async () => {
  show({ type: 'info_action', category: 'va' });
  const agent = createAgent();
  await agent.act({
    steps: [
      {
        ref: 'Type of governance action',
        action: 'setValue',
        args: ['Treasury withdrawals'],
      },
    ],
  });
  expect(change).toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Clear all filters' }));
  expect(change).toHaveBeenLastCalledWith({}, [], true);
});
test('selecting a match replaces the opposite identity and uses the stored ID', async () => {
  search.mockResolvedValue([
    { kind: 'action', id: 'action1', label: 'Improve the constitution' },
  ]);
  show({ drep: 'drep1alice' }, [
    { kind: 'drep', id: 'drep1alice', label: 'Alice' },
  ]);
  fireEvent.change(
    screen.getByRole('combobox', { name: 'One DRep or one governance action' }),
    { target: { value: 'constitution' } },
  );
  fireEvent.click(
    await screen.findByRole('option', { name: /Improve the constitution/ }),
  );
  expect(change).toHaveBeenCalledWith({ action: 'action1', category: 'va' }, [
    { kind: 'action', id: 'action1', label: 'Improve the constitution' },
  ]);
});

test('a search failure never mutates the selected filters', async () => {
  search.mockRejectedValue(new Error('offline'));
  show({ category: 'n' });
  fireEvent.change(
    screen.getByRole('combobox', { name: 'One DRep or one governance action' }),
    { target: { value: 'ada' } },
  );
  expect(
    await screen.findByText(
      'Could not load matches. Try typing your search again.',
    ),
  ).toBeVisible();
  expect(change).not.toHaveBeenCalled();
});
test('a superseded result cannot replace the current search or announce an old miss', async () => {
  let finish: (value: unknown) => void = () => {};
  search
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    )
    .mockResolvedValue([{ kind: 'drep', id: 'drep1alice', label: 'Alice' }]);
  show();
  const input = screen.getByRole('combobox', {
    name: 'One DRep or one governance action',
  });
  fireEvent.change(input, { target: { value: 'old' } });
  await waitFor(() => expect(search).toHaveBeenCalledTimes(1));
  fireEvent.change(input, { target: { value: 'alice' } });
  await screen.findByRole('option', { name: /Alice/ });
  finish([]);
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(
    screen.queryByText('No matches. The filters have not changed.'),
  ).toBeNull();
  expect(screen.getByRole('option', { name: /Alice/ })).toBeVisible();
});

test('choosing a DRep preserves an explicit Show selection', async () => {
  search.mockResolvedValue([
    { kind: 'drep', id: 'drep1alice', label: 'Alice' },
  ]);
  show({ category: 'n' });
  fireEvent.change(
    screen.getByRole('combobox', { name: 'One DRep or one governance action' }),
    { target: { value: 'alice' } },
  );
  fireEvent.click(await screen.findByRole('option', { name: /Alice/ }));
  expect(change).toHaveBeenCalledWith({ category: 'n', drep: 'drep1alice' }, [
    { kind: 'drep', id: 'drep1alice', label: 'Alice' },
  ]);
});

test('replacing an action with a DRep releases the forced votes-only category', async () => {
  search.mockResolvedValue([
    { kind: 'drep', id: 'drep1alice', label: 'Alice' },
  ]);
  show({ category: 'va', action: 'action1' }, [
    { kind: 'action', id: 'action1', label: 'Action' },
  ]);
  fireEvent.change(
    screen.getByRole('combobox', { name: 'One DRep or one governance action' }),
    { target: { value: 'alice' } },
  );
  fireEvent.click(await screen.findByRole('option', { name: /Alice/ }));
  expect(change).toHaveBeenCalledWith({ drep: 'drep1alice' }, [
    { kind: 'drep', id: 'drep1alice', label: 'Alice' },
  ]);
});
test('both filter fields start right under their labels so the controls line up', () => {
  show();
  const search = screen.getByRole('combobox', {
    name: 'One DRep or one governance action',
  });
  const help = screen.getByText(
    'Search by name, DRep ID or action ID. Choose a match to apply it.',
  );
  expect(search).toHaveAccessibleDescription(help.textContent!);
  expect(
    search.compareDocumentPosition(help) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
});

const identity = () =>
  screen.getByRole('combobox', { name: 'One DRep or one governance action' });

test('names $handle in the search help while ADA Handles are on', () => {
  handlesOn.value = true;
  show();
  expect(identity()).toHaveAccessibleDescription(
    'Search by name, $handle, DRep ID or action ID. Choose a match to apply it.',
  );
});

test('keeps the plain search help while ADA Handles are off', () => {
  show();
  expect(identity()).toHaveAccessibleDescription(
    'Search by name, DRep ID or action ID. Choose a match to apply it.',
  );
});

test('a DRep $handle resolves to that DRep and filters the feed by it', async () => {
  handlesOn.value = true;
  resolveHandle.mockResolvedValue({
    handle: 'alice',
    kind: 'drep',
    holder: 'drep1alice',
    holderType: 'script',
    drepId: 'drep1alice',
    checkedAt: '2026-12-20T00:00:00Z',
  });
  show();
  fireEvent.change(identity(), { target: { value: '$Alice' } });
  fireEvent.change(identity(), { target: { value: '$alice' } });
  fireEvent.click(await screen.findByRole('option', { name: /\$alice/ }));
  expect(resolveHandle).toHaveBeenCalledWith('alice', expect.any(AbortSignal));
  expect(search).not.toHaveBeenCalledWith('$alice', expect.anything());
  expect(change).toHaveBeenCalledWith({ drep: 'drep1alice' }, [
    { kind: 'drep', id: 'drep1alice', label: '$alice' },
  ]);
});

test('a $handle held by a wallet, or unknown, offers no DRep to filter by', async () => {
  handlesOn.value = true;
  resolveHandle.mockResolvedValueOnce({
    handle: 'bob',
    kind: 'handle',
    holder: 'stake1bob',
    holderType: 'wallet',
    checkedAt: '2026-12-20T00:00:00Z',
  });
  show();
  fireEvent.change(identity(), { target: { value: '$bob' } });
  expect(
    await screen.findByText('No matches. The filters have not changed.'),
  ).toBeVisible();
  resolveHandle.mockRejectedValueOnce(
    Object.assign(new Error('Not found'), {
      isAxiosError: true,
      response: { status: 404 },
    }),
  );
  fireEvent.change(identity(), { target: { value: '$nobody' } });
  await waitFor(() =>
    expect(resolveHandle).toHaveBeenCalledWith(
      'nobody',
      expect.any(AbortSignal),
    ),
  );
  expect(
    await screen.findByText('No matches. The filters have not changed.'),
  ).toBeVisible();
});
