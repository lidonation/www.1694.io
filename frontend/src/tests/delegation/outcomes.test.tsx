import { fireEvent, render, screen } from '@testing-library/react';
import { createAgent } from '@ui-sdk/react/agent';
import type { ComponentProps } from 'react';
import { NextIntlClientProvider } from 'next-intl';
import { expect, test, vi } from 'vitest';
import { DelegationResult } from '@/components/organisms/DelegationResult';
import { transactionExplorerUrl } from '@/lib/external/urls';
import type { UnsentOutcome } from '../../../types/transactionOutcome';
import messages from '../../../messages/en.json';
vi.mock('@/navigation', () => ({
  Link: ({ children, ...props }: ComponentProps<'a'>) => (
    <a
      {...props}
      onClick={(event) => {
        props.onClick?.(event);
        event.preventDefault();
      }}
    >
      {children}
    </a>
  ),
}));
const agent = createAgent();
const hash = 'ab'.repeat(32);
function setup(outcome: UnsentOutcome) {
  const callbacks = {
    onClose: vi.fn(),
    onRetry: vi.fn(),
  };
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <DelegationResult
        outcome={outcome}
        currentName="Grace Hopper"
        {...callbacks}
      />
    </NextIntlClientProvider>,
  );
  return callbacks;
}
test.each([
  [
    { status: 'declined' },
    'Delegation cancelled',
    'Nothing was sent. You still delegate to Grace Hopper.',
  ],
  [
    { status: 'failed', reason: 'Not enough ada' },
    'The delegation did not go through',
    'Nothing changed. You still delegate to Grace Hopper.',
  ],
  [
    { status: 'rejected', reason: 'Network reason' },
    'The delegation did not go through',
    'Nothing changed. You still delegate to Grace Hopper.',
  ],
] as const)(
  'renders %s with current delegation and deliberate retry',
  (outcome, title, body) => {
    const c = setup(outcome);
    expect(screen.getByRole('dialog', { name: title })).toBeInTheDocument();
    expect(screen.getByText(body)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(c.onRetry).toHaveBeenCalledOnce();
    if ('reason' in outcome)
      expect(screen.getByText(outcome.reason)).toBeInTheDocument();
  },
);
test('explorer bases distinguish networks and encode untrusted hash text', () => {
  expect(transactionExplorerUrl(hash, 'mainnet')).toBe(
    `https://cardanoscan.io/transaction/${hash}`,
  );
  expect(transactionExplorerUrl(hash, 'preview')).toBe(
    `https://preview.cardanoscan.io/transaction/${hash}`,
  );
  expect(transactionExplorerUrl('../?x', 'preview')).toBe(
    'https://preview.cardanoscan.io/transaction/..%2F%3Fx',
  );
});
test('a first-time delegator is not told they still delegate to a nonexistent DRep', () => {
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <DelegationResult
        outcome={{ status: 'declined' }}
        currentName={null}
        onClose={vi.fn()}
        onRetry={vi.fn()}
      />
    </NextIntlClientProvider>,
  );
  expect(
    screen.getByText('Nothing was sent. You are not delegated to a DRep.'),
  ).toBeInTheDocument();
});

test('the agent bridge can discover the controls and try again', async () => {
  const c = setup({ status: 'declined' });
  const controls = agent
    .snapshot()
    .filter((entry) => !entry.offPage && entry.component !== 'more');
  for (const entry of controls)
    expect(entry.label, entry.component).toBeTruthy();
  const result = await agent.act({
    steps: [{ ref: 'Try again', action: 'press', args: [] }],
  });
  expect(result.ok, result.error?.message).toBe(true);
  expect(c.onRetry).toHaveBeenCalledOnce();
});
