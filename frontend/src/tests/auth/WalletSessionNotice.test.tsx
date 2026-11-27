import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { expect, test, vi } from 'vitest';
import { createAgent } from '@ui-sdk/react/agent';
import messages from '../../../messages/en.json';
import { WalletSessionNotice } from '@/components/organisms/WalletSessionNotice';
test('account change names the previous account and offers only sign in or not now', async () => {
  const onSignIn = vi.fn();
  const onDismiss = vi.fn();
  const agent = createAgent();
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <WalletSessionNotice
        change={{
          reason: 'account_changed',
          stakeAddress: 'stake_test1previous',
        }}
        onSignIn={onSignIn}
        onDismiss={onDismiss}
      />
    </NextIntlClientProvider>,
  );
  expect(screen.getByRole('dialog')).toHaveAccessibleName(
    'You have been signed out',
  );
  expect(screen.getByText(/stake_test1previous/)).toBeVisible();
  expect(
    screen.queryByRole('button', { name: 'Close' }),
  ).not.toBeInTheDocument();
  await waitFor(() =>
    expect(
      screen.getByRole('heading', { name: 'You have been signed out' }),
    ).toHaveFocus(),
  );
  expect(agent.snapshot()).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  expect(onSignIn).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
  expect(onDismiss).toHaveBeenCalledOnce();
});
