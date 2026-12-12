import { fireEvent, render, screen } from '@testing-library/react';
import { createAgent } from '@ui-sdk/react/agent';
import type { ComponentProps } from 'react';
import { NextIntlClientProvider } from 'next-intl';
import { expect, test, vi } from 'vitest';
import { DelegationResult } from '@/components/organisms/DelegationResult';
import { transactionExplorerUrl } from '@/lib/external/urls';
import type { TransactionOutcome } from '../../../types/transactionOutcome';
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
function setup(outcome: TransactionOutcome) {
  const callbacks = {
    onClose: vi.fn(),
    onRetry: vi.fn(),
    onCheckAgain: vi.fn(),
  };
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <DelegationResult
        outcome={outcome}
        targetId="drep1target"
        targetName="Ada Lovelace"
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
test('submitted exposes three ordered steps, a full hash, and a safe external link', () => {
  const c = setup({ status: 'submitted', hash });
  expect(screen.getAllByRole('listitem')).toHaveLength(3);
  expect(
    screen.getByText('Waiting for confirmation').closest('li'),
  ).toHaveAttribute('aria-current', 'step');
  expect(screen.getByText(hash)).toBeInTheDocument();
  const link = screen.getByRole('link', { name: /View transaction/ });
  expect(link).toHaveAttribute('href', transactionExplorerUrl(hash));
  expect(link).toHaveAttribute('target', '_blank');
  expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  fireEvent.click(screen.getAllByRole('button', { name: 'Close' }).at(-1)!);
  expect(c.onClose).toHaveBeenCalled();
});
test('timeout offers Check again, never Try again', () => {
  const c = setup({ status: 'timedOut', hash });
  expect(screen.getByText(/It may still go through/)).toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Try again' }),
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
  expect(c.onCheckAgain).toHaveBeenCalledOnce();
});
test('confirmed names the target and links its timeline with indexing-delay copy', () => {
  const c = setup({ status: 'confirmed', hash });
  expect(
    screen.getByRole('dialog', { name: 'You now delegate to Ada Lovelace' }),
  ).toBeInTheDocument();
  expect(
    screen.getByText(
      'The profile and your voter page may take a few minutes to show it.',
    ),
  ).toBeInTheDocument();
  expect(
    screen.getByRole('link', { name: 'View their timeline' }),
  ).toHaveAttribute('href', '/dreps/drep1target/timeline');
  fireEvent.click(screen.getByRole('link', { name: 'View their timeline' }));
  expect(c.onClose).toHaveBeenCalledOnce();
});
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
        targetId="target"
        targetName="Ada"
        currentName={null}
        onClose={vi.fn()}
        onRetry={vi.fn()}
        onCheckAgain={vi.fn()}
      />
    </NextIntlClientProvider>,
  );
  expect(
    screen.getByText('Nothing was sent. You are not delegated to a DRep.'),
  ).toBeInTheDocument();
});

test('the agent bridge can discover the timeout controls and check the existing transaction', async () => {
  const c = setup({ status: 'timedOut', hash });
  const controls = agent
    .snapshot()
    .filter((entry) => !entry.offPage && entry.component !== 'more');
  for (const entry of controls)
    expect(entry.label, entry.component).toBeTruthy();
  expect(controls.map((entry) => entry.label)).toEqual(
    expect.arrayContaining([
      'Still waiting for confirmation',
      'Check again',
      'Close',
    ]),
  );
  const result = await agent.act({
    steps: [{ ref: 'Check again', action: 'press', args: [] }],
  });
  expect(result.ok, result.error?.message).toBe(true);
  expect(c.onCheckAgain).toHaveBeenCalledOnce();
});
