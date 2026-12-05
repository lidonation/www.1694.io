import { StrictMode } from 'react';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { EntityClaimConfirmation } from '@/components/entities/EntityClaimConfirmation';
import { ClaimRequestError } from '@/services/requests/entityClaims';
import { renderUi } from './ui/helpers';
const api = vi.hoisted(() => ({
  confirmClaim: vi.fn(),
  readClaim: vi.fn(),
  resendClaim: vi.fn(),
}));
const auth = vi.hoisted(() => ({
  isAuthenticated: false,
  requestSignIn: vi.fn(),
}));
vi.mock('@/context/authContext', () => ({ useAuth: () => auth }));
vi.mock('@/services/requests/entityClaims', async (original) => ({
  ...(await original<typeof import('@/services/requests/entityClaims')>()),
  ...api,
}));
const id = '12345678-1234-4234-8234-123456789abc',
  token = 'a'.repeat(64);
beforeEach(() => {
  vi.clearAllMocks();
  auth.isAuthenticated = false;
  window.history.replaceState(
    null,
    '',
    `/en/entity-claims/confirm#claimId=${id}&token=${token}`,
  );
});
test('scrubs fragment, survives StrictMode, and confirms only once on explicit action', async () => {
  api.confirmClaim.mockResolvedValue({ confirmed: true });
  renderUi(
    <StrictMode>
      <EntityClaimConfirmation />
    </StrictMode>,
  );
  await waitFor(() => expect(window.location.hash).toBe(''));
  expect(api.confirmClaim).not.toHaveBeenCalled();
  fireEvent.click(await screen.findByRole('button', { name: 'Confirm email' }));
  await screen.findByRole('heading', { name: 'Your email is confirmed' });
  expect(api.confirmClaim).toHaveBeenCalledExactlyOnceWith(id, token);
  expect(api.readClaim).not.toHaveBeenCalled();
});
test('only the authenticated claimant read establishes already-confirmed', async () => {
  auth.isAuthenticated = true;
  api.readClaim.mockResolvedValue({ emailConfirmedAt: '2026-12-05T00:00:00Z' });
  renderUi(<EntityClaimConfirmation />);
  await screen.findByRole('heading', {
    name: 'Your email is already confirmed',
  });
  expect(api.confirmClaim).not.toHaveBeenCalled();
  expect(
    screen.queryByRole('button', { name: 'Send a new confirmation email' }),
  ).not.toBeInTheDocument();
});
test('invalid fragments cannot submit or disclose private claim state', async () => {
  window.history.replaceState(null, '', '/en/entity-claims/confirm#token=bad');
  renderUi(<EntityClaimConfirmation />);
  await screen.findByRole('heading', {
    name: 'This link has expired or is unavailable',
  });
  expect(api.confirmClaim).not.toHaveBeenCalled();
  expect(api.readClaim).not.toHaveBeenCalled();
});

test('remounting after sign-in recovers only the claim ID, never the secret', async () => {
  const view = renderUi(<EntityClaimConfirmation />);
  await waitFor(() => expect(window.location.hash).toBe(''));
  expect(JSON.stringify(window.history.state)).not.toContain(token);
  view.unmount();
  auth.isAuthenticated = true;
  api.readClaim.mockResolvedValue({ emailConfirmedAt: '2026-12-05T00:00:00Z' });
  renderUi(<EntityClaimConfirmation />);
  await screen.findByRole('heading', {
    name: 'Your email is already confirmed',
  });
  expect(api.confirmClaim).not.toHaveBeenCalled();
});

test('an expired link reads the private claim once and offers one resend at a time', async () => {
  auth.isAuthenticated = true;
  api.readClaim.mockResolvedValue({
    emailConfirmedAt: null,
    state: 'submitted',
  });
  api.confirmClaim.mockRejectedValue(new ClaimRequestError(400));
  let sent!: (value: { sent: true }) => void;
  api.resendClaim.mockReturnValue(
    new Promise((resolve) => {
      sent = resolve;
    }),
  );
  renderUi(<EntityClaimConfirmation />);
  fireEvent.click(await screen.findByRole('button', { name: 'Confirm email' }));
  await screen.findByRole('heading', {
    name: 'This link has expired or is unavailable',
  });
  const resend = await screen.findByRole('button', {
    name: 'Send a new confirmation email',
  });
  expect(api.readClaim).toHaveBeenCalledTimes(1);
  fireEvent.click(resend);
  fireEvent.click(resend);
  expect(api.resendClaim).toHaveBeenCalledExactlyOnceWith(id);
  sent({ sent: true });
  await screen.findByText(/A new confirmation email was sent/);
  expect(
    screen.getByRole('link', { name: 'Back to Cardano Entities' }),
  ).toHaveAttribute(
    'href',
    expect.stringMatching(/\/cardano-treasury-funded-entities$/),
  );
});
