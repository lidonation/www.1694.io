import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, test } from 'vitest';
import messages from '../../../messages/en.json';
import { StakeholderViewCta } from '@/components/surveys/StakeholderView';

const poll = { txHash: 'a'.repeat(64), index: 1 };
const show = (prominent: boolean) =>
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <StakeholderViewCta poll={poll} prominent={prominent} />
    </NextIntlClientProvider>,
  );

describe('StakeholderViewCta', () => {
  test.each([true, false])('links to the poll (prominent: %s)', (prominent) => {
    show(prominent);
    expect(
      screen
        .getByRole('link', { name: 'Share your view' })
        .getAttribute('href'),
    ).toContain(`/cardano-governance-surveys/${poll.txHash}/1`);
    expect(screen.queryByText('No stakeholder views yet') !== null).toBe(
      prominent,
    );
  });
});
