import { fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { useState } from 'react';
import { expect, test, vi } from 'vitest';
import { VotingFeeChoice } from '@/components/governance/VotingFeeChoice';
import type { FeeSelection } from '@/lib/cardano/votingCenterFees';
import en from '../../../../messages/en.json';

test('describes the unavailable self-pay option and enables it after connection', () => {
  const change = vi.fn();
  function Fees() {
    const [connected, setConnected] = useState(false);
    const [value, setValue] = useState<FeeSelection>({ mode: 'sponsored' });
    return (
      <VotingFeeChoice
        value={value}
        onChange={(next) => {
          setValue(next);
          change(next);
        }}
        walletRequirement={
          connected
            ? undefined
            : {
                reason: 'Connect a browser wallet to pay the fee.',
                connect: (
                  <button onClick={() => setConnected(true)}>
                    Connect a wallet
                  </button>
                ),
              }
        }
      />
    );
  }
  render(
    <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      <Fees />
    </NextIntlClientProvider>,
  );
  const selfPay = screen.getByRole('radio', { name: en.votingFees.selfPay });
  expect(selfPay).toHaveAccessibleDescription(
    'Connect a browser wallet to pay the fee.',
  );
  expect(selfPay).toHaveAttribute('aria-disabled', 'true');
  fireEvent.click(screen.getByRole('button', { name: 'Connect a wallet' }));
  expect(selfPay).not.toHaveAttribute('aria-disabled', 'true');
  fireEvent.click(selfPay);
  expect(change).toHaveBeenCalledWith({ mode: 'self-pay' });
});
