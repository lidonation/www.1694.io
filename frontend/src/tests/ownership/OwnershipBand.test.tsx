import { fireEvent, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { createAgent } from '@ui-sdk/react/agent';
import { OwnershipBand } from '@/components/ownership/OwnershipBand';
import type { ProfileOwnershipState } from '@/hooks/profileOwnership.types';
import { renderUi, expectNoAxeViolations } from '../components/ui/helpers';

const ownerActions = /Claim profile|Edit profile|Write a note/;
const states: ProfileOwnershipState[] = [
  'visitor',
  'checking',
  'not-owner',
  'owner-unclaimed',
  'owner-claimed',
  'unavailable',
];
test.each(states)(
  '%s is named, accessible, and exposes only its allowed actions',
  async (state) => {
    const { container } = renderUi(
      <OwnershipBand
        state={state}
        address="addr_signed_in"
        drepId="drep_target"
        onSignIn={vi.fn()}
        onRetry={vi.fn()}
        settingsHref="/dreps/drep_target/settings"
      />,
    );
    const settings = screen.queryByRole('link', { name: 'Profile settings' });
    if (state === 'owner-claimed' || state === 'owner-unclaimed')
      expect(settings).toHaveAttribute(
        'href',
        '/en/dreps/drep_target/settings',
      );
    else expect(settings).not.toBeInTheDocument();
    const actions = screen.queryAllByRole('link', { name: ownerActions });
    expect(actions).toHaveLength(state === 'owner-claimed' ? 2 : 0);
    expect(
      Boolean(screen.queryByRole('button', { name: 'Claim profile' })),
    ).toBe(state === 'owner-unclaimed');
    if (state === 'not-owner') {
      expect(screen.getByText(/addr_signed_in/)).toHaveTextContent(
        /switch.*account/i,
      );
    }
    await expectNoAxeViolations(container);
  },
);

test('Sign in and Try again call their supplied actions, including the SDK bridge', async () => {
  const onSignIn = vi.fn();
  const onRetry = vi.fn();
  const { rerender } = renderUi(
    <OwnershipBand
      state="visitor"
      address=""
      drepId="target"
      onSignIn={onSignIn}
      onRetry={onRetry}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  expect(onSignIn).toHaveBeenCalledOnce();
  const agent = createAgent();
  await agent.act({ steps: [{ ref: 'Sign in', action: 'press' }] });
  expect(onSignIn).toHaveBeenCalledTimes(2);
  rerender(null);
  renderUi(
    <OwnershipBand
      state="unavailable"
      address=""
      drepId="target"
      onSignIn={onSignIn}
      onRetry={onRetry}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(onRetry).toHaveBeenCalledOnce();
});
