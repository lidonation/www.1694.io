import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, expect, test, vi } from 'vitest';
import type { GovernanceSession } from '@/auth/governanceSession';
import { SurveyAnswerAccess } from '@/components/surveys/SurveyAnswerAccess';
import {
  getRoleMenuState,
  resetRoleMenuForTests,
} from '@/components/roles/roleMenu';
import messages from '../../../../messages/en.json';

const mock = vi.hoisted(() => ({
  verified: vi.fn(),
  switchRole: vi.fn(),
  set: vi.fn(),
  auth: vi.fn(),
}));
vi.mock('@/auth/governanceSession', () => ({
  getVerifiedRoles: mock.verified,
  switchGovernanceRole: mock.switchRole,
}));
vi.mock('@/components/votingCenter/useVotingCenter', () => ({
  useSetGovernanceSession: () => mock.set,
}));
vi.mock('@/context/authContext', () => ({ useAuth: mock.auth }));
const stakeholder: GovernanceSession = {
  role: 'stakeholder',
  credential: 'stake',
  expiresAt: '2027-01-01',
};
const keyholder: GovernanceSession = {
  role: 'keyholder',
  credential: 'payment',
  expiresAt: '2027-01-01',
};

beforeEach(() => {
  vi.resetAllMocks();
  resetRoleMenuForTests();
  mock.auth.mockReturnValue({});
  mock.verified.mockResolvedValue([]);
});

function show(tags: number[], session?: GovernanceSession, scriptDRep = false) {
  const onAnswer = vi.fn();
  render(
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
      <QueryClientProvider client={new QueryClient()}>
        <SurveyAnswerAccess
          tags={tags}
          session={session}
          scriptDRep={scriptDRep}
          onAnswer={onAnswer}
        />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
  return onAnswer;
}

test('one eligible verified role can answer without a picker', () => {
  const answer = show([3], stakeholder);
  expect(
    screen.queryByRole('radiogroup', { name: 'Answer as' }),
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Answer this survey' }));
  expect(answer).toHaveBeenCalledOnce();
});

test('multiple verified eligible roles switch through the session API', async () => {
  mock.verified.mockResolvedValue([stakeholder, keyholder]);
  mock.switchRole.mockResolvedValue(keyholder);
  show([3, 4], stakeholder);
  expect(
    await screen.findByRole('radio', { name: 'Cardanizen / Stakeholder' }),
  ).toBeChecked();
  expect(
    screen.getByText(
      'Each role answers separately; you can answer once as each.',
    ),
  ).toBeVisible();
  fireEvent.click(screen.getByRole('radio', { name: 'Keyholder' }));
  await waitFor(() => expect(mock.set).toHaveBeenCalledWith(keyholder));
  expect(mock.switchRole).toHaveBeenCalledWith('keyholder');
});

test('offers a held but unverified role sign-in instead of the form', () => {
  mock.auth.mockReturnValue({ walletApi: {}, isAuthenticated: true });
  show([4], stakeholder);
  expect(
    screen.queryByRole('button', { name: 'Answer this survey' }),
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Sign in as Keyholder' }));
  expect(getRoleMenuState().signingIn).toBe('keyholder');
});

test('uses the verified legacy delegator without a second stake proof', () => {
  const answer = show([3], { ...stakeholder, role: 'delegator' });
  fireEvent.click(screen.getByRole('button', { name: 'Answer this survey' }));
  expect(answer).toHaveBeenCalledOnce();
  expect(
    screen.queryByRole('button', { name: /^Sign in as/ }),
  ).not.toBeInTheDocument();
});

test('ineligible roles have no form; script DReps get Voting Center guidance', () => {
  show([0], stakeholder, true);
  expect(
    screen.getByText(/Script DReps answer only with their vote/),
  ).toBeVisible();
  expect(screen.getByText(/signed-in role is not eligible/)).toBeVisible();
  expect(
    screen.queryByRole('button', { name: 'Answer this survey' }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: /^Sign in as/ }),
  ).not.toBeInTheDocument();
});
