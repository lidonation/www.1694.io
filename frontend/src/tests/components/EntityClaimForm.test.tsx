import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { EntityClaimForm } from '@/components/entities/EntityClaimForm';
import { renderUi, expectNoAxeViolations } from './ui/helpers';
import { setDraftOwner, accountDraftKey } from '@/lib/accountDrafts';
import { UnsavedChangesContext } from '@/components/providers/UnsavedChangesProvider';
import { createAgent } from '@ui-sdk/react/agent';
const api = vi.hoisted(() => ({
  issueClaimCode: vi.fn(),
  submitClaim: vi.fn(),
}));
vi.mock('@/services/requests/entityClaims', async (original) => ({
  ...(await original<typeof import('@/services/requests/entityClaims')>()),
  ...api,
}));
const props = {
  slug: 'kijani-labs',
  name: 'Kijani Labs',
  domain: 'example.org',
  address: 'addr_alice',
  onSent: vi.fn(),
};
function mount() {
  return renderUi(
    <UnsavedChangesContext.Provider
      value={{
        register: () => () => {},
        open: vi.fn(),
        requestHandoff: vi.fn(),
        requestReload: vi.fn(),
        markSaved: vi.fn(),
      }}
    >
      <EntityClaimForm {...props} />
    </UnsavedChangesContext.Provider>,
  );
}
beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  setDraftOwner('alice', 0);
  api.issueClaimCode.mockResolvedValue({
    code: '1694-claim-ABCD-EFGH',
    // Relative to now: a fixed date would expire and fail the suite later.
    expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
  });
  api.submitClaim.mockReset();
  props.onSent.mockReset();
});
async function fill() {
  await screen.findByText('1694-claim-ABCD-EFGH');
  for (const [label, value] of [
    ['Your name', 'Ada'],
    ['Your role', 'Director'],
    ['Organisation email address', 'ada@example.org'],
    ['Link to the published code', 'https://example.org/proof'],
  ])
    fireEvent.input(screen.getByLabelText(label), { target: { value } });
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(screen.getByRole('button', { name: 'Review claim' }));
  await screen.findByRole('button', { name: 'Send claim' });
}
test('validates, focuses summary, preserves review on failure/reload and clears only after success', async () => {
  const view = mount();
  await screen.findByText('1694-claim-ABCD-EFGH');
  fireEvent.click(screen.getByRole('button', { name: 'Review claim' }));
  await waitFor(() =>
    expect(document.activeElement).toHaveAttribute('tabindex', '-1'),
  );
  expect(api.submitClaim).not.toHaveBeenCalled();
  await fill();
  expect(screen.getByText('addr_alice')).toBeVisible();
  api.submitClaim.mockRejectedValueOnce(new Error('offline'));
  fireEvent.click(screen.getByRole('button', { name: 'Send claim' }));
  await screen.findByText(/could not confirm that your claim was sent/);
  expect(screen.getByRole('button', { name: 'Send claim' })).toBeVisible();
  view.unmount();
  mount();
  await screen.findByRole('button', { name: 'Send claim' });
  expect(screen.getByText('ada@example.org')).toBeVisible();
  api.submitClaim.mockResolvedValueOnce({ id: 'claim' });
  fireEvent.click(screen.getByRole('button', { name: 'Send claim' }));
  await waitFor(() => expect(props.onSent).toHaveBeenCalled());
  expect(api.submitClaim).toHaveBeenLastCalledWith(
    'kijani-labs',
    expect.objectContaining({ email: 'ada@example.org' }),
    'en',
  );
  expect(
    sessionStorage.getItem(accountDraftKey('form:entity-claim:kijani-labs')!),
  ).toBeNull();
});
test('drafts never cross accounts and controls are accessible to keyboard and agents', async () => {
  const view = mount();
  await fill();
  view.unmount();
  setDraftOwner('bob', 0);
  const other = mount();
  await screen.findByText('1694-claim-ABCD-EFGH');
  expect(screen.getByLabelText('Your name')).toHaveValue('');
  const agent = createAgent();
  expect(JSON.stringify(await agent.snapshot())).toContain('Review claim');
  await expectNoAxeViolations(other.container);
});
test('Try again appears only after a code failure, and an expired code says so before a fresh one is loaded', async () => {
  let issue!: (value: { code: string; expiresAt: string }) => void;
  api.issueClaimCode.mockReturnValueOnce(
    new Promise((resolve) => {
      issue = resolve;
    }),
  );
  mount();
  await screen.findByText('Loading code…');
  expect(
    screen.queryByRole('button', { name: 'Try loading the code again' }),
  ).not.toBeInTheDocument();
  issue({
    code: '1694-claim-ABCD-EFGH',
    expiresAt: new Date(Date.now() + 50).toISOString(),
  });
  await screen.findByText('1694-claim-ABCD-EFGH');
  await new Promise((resolve) => setTimeout(resolve, 60));
  fireEvent.click(screen.getByRole('button', { name: 'Review claim' }));
  await screen.findByText(/Your claim code has expired/);
  api.issueClaimCode.mockResolvedValueOnce({
    code: '1694-claim-WXYZ-2345',
    expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
  });
  fireEvent.click(
    screen.getByRole('button', { name: 'Try loading the code again' }),
  );
  await screen.findByText('1694-claim-WXYZ-2345');
  expect(
    screen.queryByText(/Your claim code has expired/),
  ).not.toBeInTheDocument();
});
