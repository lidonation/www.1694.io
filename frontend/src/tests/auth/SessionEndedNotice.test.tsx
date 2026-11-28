import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { expect, test, vi } from 'vitest';
import { createAgent } from '@ui-sdk/react/agent';
import messages from '../../../messages/en.json';
import { SessionEndedNotice } from '@/components/organisms/SessionEndedNotice';
test('session ended requires an explicit choice, has a focusable title and named actions', async () => {
  const signIn = vi.fn(),
    dismiss = vi.fn();
  const agent = createAgent();
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <SessionEndedNotice onSignIn={signIn} onDismiss={dismiss} />
    </NextIntlClientProvider>,
  );
  const dialog = screen.getByRole('dialog', { name: 'Your session has ended' });
  expect(
    screen.queryByRole('button', { name: 'Close' }),
  ).not.toBeInTheDocument();
  await waitFor(() => expect(screen.getByRole('heading')).toHaveFocus());
  fireEvent.keyDown(dialog, { key: 'Escape' });
  fireEvent.pointerDown(document.body);
  fireEvent.pointerUp(document.body);
  fireEvent.click(document.body);
  expect(dialog).toBeVisible();
  expect(dismiss).not.toHaveBeenCalled();
  expect(
    agent.snapshot().some((entry) => entry.label === 'Sign in again'),
  ).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Sign in again' }));
  expect(signIn).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
  expect(dismiss).toHaveBeenCalledOnce();
});
