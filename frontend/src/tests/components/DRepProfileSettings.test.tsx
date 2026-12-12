import { act, fireEvent, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createAgent } from '@ui-sdk/react/agent';
import { beforeEach, expect, test, vi } from 'vitest';
import { DRepProfileSettings } from '@/components/dreps/DRepProfileSettings';
import type { ProfileOwnershipState } from '@/hooks/profileOwnership.types';
import { renderUi } from './ui/helpers';

const id = 'drep1testcredential';
const mocks = vi.hoisted(() => ({
  owner: 'owner-claimed' as ProfileOwnershipState,
  retired: false,
  run: vi.fn(),
  confirm: vi.fn(),
}));
vi.mock('@/hooks/useProfileOwnership', () => ({
  useProfileOwnership: () => ({
    state: mocks.owner,
    isOwner: mocks.owner === 'owner-claimed',
  }),
}));
vi.mock('@/hooks/useGetSingleDRepQuery', () => ({
  useGetSingleDRepQuery: () => ({ dRep: { view: id, retired: mocks.retired } }),
}));
vi.mock('@/context/globalContext', () => ({ useWallet: () => ({}) }));
vi.mock('@/lib/cardano/drepRetirement', () => ({ retireDRep: mocks.run }));
vi.mock('@/services/requests/checkTxExists', () => ({
  checkTxExists: mocks.confirm,
}));

const render = () =>
  renderUi(
    <QueryClientProvider client={new QueryClient()}>
      <DRepProfileSettings drepId={id} />
    </QueryClientProvider>,
  );
const title = 'Retire as a DRep';
const open = async () => {
  fireEvent.click(screen.getByRole('button', { name: title }));
  return within(await screen.findByRole('dialog', { name: title }));
};
const confirm = async () => {
  const dialog = await open();
  fireEvent.change(dialog.getByRole('textbox'), { target: { value: id } });
  fireEvent.click(dialog.getByRole('button', { name: title }));
  return dialog;
};
beforeEach(() => {
  mocks.owner = 'owner-claimed';
  mocks.retired = false;
  mocks.run.mockReset();
  mocks.confirm.mockReset();
});

test('links to the existing editor and requires an exact DRep ID, including paste', async () => {
  render();
  expect(screen.getByRole('link', { name: 'Update profile' })).toHaveAttribute(
    'href',
    `/en/dreps/workflow/profile/update/step1?drep=${id}`,
  );
  await createAgent().act({ steps: [{ ref: title, action: 'press' }] });
  const dialog = within(await screen.findByRole('dialog', { name: title }));
  const input = dialog.getByRole('textbox');
  const button = dialog.getByRole('button', { name: title });
  expect(button).toBeDisabled();
  fireEvent.change(input, { target: { value: id + ' ' } });
  expect(input).toHaveAttribute('aria-invalid', 'true');
  expect(dialog.getByText('This does not match your DRep ID.')).toBeVisible();
  expect(button).toBeDisabled();
  const clipboardData = { getData: () => id };
  expect(fireEvent.paste(input, { clipboardData })).toBe(true);
  fireEvent.input(input, {
    target: { value: id },
    inputType: 'insertFromPaste',
  });
  expect(button).toBeEnabled();
  expect(mocks.run).not.toHaveBeenCalled();
});

test.each([
  ['wrongKey', /connect the wallet/i],
  ['declined', /you declined/i],
  ['signFailed', /could not be signed/i],
  ['prepareFailed', /could not be prepared/i],
  ['rejected', /did not accept/i],
])('shows %s without claiming retirement', async (state, copy) => {
  mocks.run.mockResolvedValue({ state });
  render();
  await confirm();
  expect(await screen.findByText(copy)).toBeVisible();
  expect(
    screen.queryByRole('link', { name: 'Register again' }),
  ).not.toBeInTheDocument();
});

test('reports preparation, wallet approval, submission and confirmed retirement', async () => {
  let finish: (value: { state: string; hash: string }) => void = () => {};
  let phase: (value: string) => void = () => {};
  mocks.run.mockImplementation(({ onPhase }) => {
    phase = onPhase;
    return new Promise((resolve) => {
      finish = resolve;
    });
  });
  mocks.confirm.mockResolvedValue(true);
  render();
  const dialog = await confirm();
  expect(await dialog.findByText(/preparing retirement/i)).toBeVisible();
  act(() => phase('waiting'));
  expect(dialog.getByText(/waiting for your wallet/i)).toBeVisible();
  vi.useFakeTimers();
  try {
    await act(async () => finish({ state: 'submitted', hash: 'txhash' }));
    expect(dialog.getByText(/submitted\. waiting/i)).toBeVisible();
    await act(async () => vi.advanceTimersByTimeAsync(3000));
    expect(dialog.getByText(/retired on-chain/i)).toBeVisible();
    fireEvent.click(dialog.getByRole('button', { name: 'Close' }));
    expect(
      screen.getByRole('link', { name: 'Register again' }),
    ).toHaveAttribute('href', '/en/dreps/register');
  } finally {
    vi.useRealTimers();
  }
});

test('after a timeout, checks the same hash without signing again', async () => {
  mocks.run.mockResolvedValue({ state: 'submitted', hash: 'txhash' });
  mocks.confirm.mockResolvedValue(false);
  render();
  const dialog = await open();
  vi.useFakeTimers();
  try {
    await act(async () => {
      fireEvent.change(dialog.getByRole('textbox'), { target: { value: id } });
      fireEvent.click(dialog.getByRole('button', { name: title }));
    });
    expect(dialog.getByText(/submitted\. waiting/i)).toBeVisible();
    await act(async () => vi.advanceTimersByTimeAsync(120_000));
    expect(dialog.getByText(/not confirmed in time/i)).toBeVisible();
    mocks.confirm.mockResolvedValue(true);
    fireEvent.click(dialog.getByRole('button', { name: 'Check again' }));
    await act(async () => vi.advanceTimersByTimeAsync(3000));
    expect(mocks.confirm).toHaveBeenLastCalledWith('txhash');
    expect(mocks.run).toHaveBeenCalledOnce();
  } finally {
    vi.useRealTimers();
  }
});

test('hides controls from other accounts and offers registration to a retired owner', () => {
  mocks.owner = 'not-owner';
  const view = render();
  expect(screen.queryByRole('button', { name: title })).not.toBeInTheDocument();
  view.unmount();
  mocks.owner = 'owner-claimed';
  mocks.retired = true;
  render();
  expect(screen.getByRole('heading', { name: 'Retired' })).toBeVisible();
  expect(screen.getByRole('link', { name: 'Register again' })).toHaveAttribute(
    'href',
    '/en/dreps/register',
  );
});
