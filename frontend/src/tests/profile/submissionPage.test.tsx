import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import type { ComponentProps } from 'react';
import { beforeEach, expect, test, vi } from 'vitest';
import { findReceipt } from '@/lib/transactions/receipts';
import { NextIntlClientProvider } from 'next-intl';
import { createAgent } from '@ui-sdk/react/agent';
import messages from '../../../messages/en.json';
import ProfileSubmissionPage from '@/components/profile/ProfileSubmissionPage';
import {
  beginProfileOperation,
  transitionProfileOperation,
  writeProfileOperation,
} from '@/lib/profileOperation';
const m = vi.hoisted(() => ({
  owner: { stakeAddress: 'stakeA', network: 0 } as {
    stakeAddress: string;
    network: number;
  } | null,
  id: 'drepA' as string | null,
  chain: vi.fn(),
  metadata: vi.fn(),
  retire: vi.fn(),
  replace: vi.fn(),
}));
vi.mock('@/navigation', () => ({
  Link: ({ children, ...props }: ComponentProps<'a'>) => (
    <a {...props}>{children}</a>
  ),
  useRouter: () => ({ replace: m.replace }),
}));
vi.mock('@/context/authContext', () => ({
  useAuth: () => ({ isAuthenticated: true, requestSignIn: vi.fn() }),
}));
vi.mock('@/context/globalContext', () => ({
  useWallet: () => ({ user: { dRepClaimInfo: { dRepIDToClaimBech32: m.id } } }),
}));
vi.mock('@/lib/accountDrafts', () => ({ draftOwner: () => m.owner }));
vi.mock('@/lib/profileDraft', () => ({ retireProfileDraft: m.retire }));
vi.mock('@/services/requests/checkTxExists', () => ({
  checkTxExists: m.chain,
}));
vi.mock('@/services/requests/getSingleDrepViaVoterId', () => ({
  getSingleDRepViaVoterId: m.metadata,
}));
vi.mock('@/constants/urls', () => ({
  CONFIGURED_NETWORK_ID: 0,
  CONFIGURED_NETWORK: 'preview',
  CONFIGURED_NETWORK_NAME: 'Preview',
}));
vi.mock('@/components/ui/ExternalLink', () => ({
  ExplorerLink: ({ id, label }: { id: string; label: string }) => (
    <a href={`https://preview.cardanoscan.io/transaction/${id}`}>{label}</a>
  ),
}));
const scope = { stakeAddress: 'stakeA', network: 0, drepId: 'drepA' };
const metadataHash = 'b'.repeat(64);
const txHash = 'a'.repeat(64);
const seed = (state: 'submitted' | 'declined' | 'confirmed' = 'submitted') => {
  let op = beginProfileOperation(
    scope,
    { url: 'https://example.com/file', hash: metadataHash },
    123,
  );
  if (state === 'declined') op = transitionProfileOperation(op, { state });
  else {
    op = transitionProfileOperation(op, { state: 'submitted', txHash });
    if (state === 'confirmed') op = transitionProfileOperation(op, { state });
  }
  writeProfileOperation(op);
  return op;
};
const mount = () =>
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <ProfileSubmissionPage />
    </NextIntlClientProvider>,
  );
beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  m.owner = { stakeAddress: 'stakeA', network: 0 };
  m.id = 'drepA';
  m.chain.mockResolvedValue(false);
  m.metadata.mockResolvedValue({ metadata: { hash: 'old' } });
  m.retire.mockResolvedValue(true);
});
test('a forged hash route without a saved operation never shows success', async () => {
  window.history.replaceState(
    null,
    '',
    '/en/dreps/workflow/profile/success?hash=' + txHash,
  );
  mount();
  expect(
    await screen.findByText(messages.profileSubmission.empty),
  ).toBeVisible();
  expect(screen.queryByText('Profile updated')).toBeNull();
  expect(m.chain).not.toHaveBeenCalled();
  expect(m.retire).not.toHaveBeenCalled();
});
test('an update on its way is followed on its confirmation page', async () => {
  seed();
  mount();
  await waitFor(() =>
    expect(m.replace).toHaveBeenCalledWith(`/transactions/${txHash}`),
  );
  expect(findReceipt(txHash)?.subject).toEqual({ kind: 'profile', ...scope });
  expect(m.chain).not.toHaveBeenCalled();
  expect(m.retire).not.toHaveBeenCalled();
  expect(screen.queryByRole('link', { name: 'Try again' })).toBeNull();
});
test('confirmed old metadata retains the draft; only the submitted hash publishes and retires the matching revision', async () => {
  seed('confirmed');
  mount();
  expect(
    await screen.findByRole('heading', {
      name: messages.profileSubmission.states.confirmed,
    }),
  ).toBeVisible();
  expect(m.retire).not.toHaveBeenCalled();
  m.metadata.mockResolvedValue({ metadata: { hash: metadataHash } });
  fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
  expect(
    await screen.findByRole('heading', { name: 'Profile updated' }),
  ).toBeVisible();
  await waitFor(() =>
    expect(m.retire).toHaveBeenCalledWith(scope, 123, undefined),
  );
});
test('decline offers review/rebuild and editing without retiring work or polling', async () => {
  seed('declined');
  mount();
  expect(
    await screen.findByRole('heading', { name: 'Nothing was submitted' }),
  ).toBeVisible();
  expect(screen.getByRole('link', { name: 'Try again' })).toHaveAttribute(
    'href',
    expect.stringContaining('/step4'),
  );
  expect(screen.getByRole('link', { name: 'Back to editing' })).toBeVisible();
  expect(m.chain).not.toHaveBeenCalled();
  expect(m.retire).not.toHaveBeenCalled();
});
test('another account cannot read or poll the saved operation', async () => {
  seed();
  m.owner = { stakeAddress: 'stakeB', network: 0 };
  mount();
  expect(
    await screen.findByText(messages.profileSubmission.empty),
  ).toBeVisible();
  expect(screen.queryByText(txHash)).toBeNull();
  expect(m.chain).not.toHaveBeenCalled();
});

test('backoff polls do not repeatedly announce an unchanged status', async () => {
  vi.useFakeTimers();
  seed('confirmed');
  const ui = mount();
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
  const status = ui.container.querySelector('[role=status]')!;
  const changed: MutationRecord[] = [];
  const observer = new MutationObserver((records) => changed.push(...records));
  observer.observe(status, {
    subtree: true,
    childList: true,
    characterData: true,
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(60000);
  });
  expect(m.metadata.mock.calls.length).toBeGreaterThan(1);
  expect(m.metadata.mock.calls.length).toBeLessThanOrEqual(6);
  expect(changed).toHaveLength(0);
  expect(m.retire).not.toHaveBeenCalled();
  observer.disconnect();
  ui.unmount();
  vi.useRealTimers();
});

test('a direct result reload restores the account-scoped DRep selection, never a query hash', async () => {
  seed('confirmed');
  m.id = null;
  localStorage.setItem(
    'account-draft:0:stakeA:drep_id_claim_data',
    JSON.stringify('drepA'),
  );
  mount();
  expect(
    await screen.findByRole('heading', {
      name: messages.profileSubmission.states.confirmed,
    }),
  ).toBeVisible();
  await waitFor(() => expect(m.metadata).toHaveBeenCalledWith('drepA'));
});
