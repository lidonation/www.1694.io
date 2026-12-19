import { createAgent } from '@ui-sdk/react/agent';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { renderUi, expectNoAxeViolations } from '../components/ui/helpers';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../messages/en.json';
import { PROFILE_LIMITS } from '../fixtures/profileLimits';
import Review from '@/components/organisms/UpdateProfileStep4';
const s = vi.hoisted(() => ({
  draft: {
    values: { givenName: 'Ada', objectives: 'New' },
    baseHash: 'base',
    savedAt: 1,
    // Mutable fixtures exercise absent drafts and malformed API responses.
  } as any,
  published: { body: { givenName: 'Ada', objectives: 'Old' } },
  result: {
    metadata: {
      hash: 'base',
      json_metadata: { body: { givenName: 'Ada', objectives: 'Old' } },
    },
    // Mutable fixtures exercise absent drafts and malformed API responses.
  } as any,
  push: vi.fn(),
  replace: vi.fn(),
  save: vi.fn(),
  retire: vi.fn(),
  refetch: vi.fn(),
  auth: true,
  network: 0,
  ownerNetwork: 0,
  fail: false,
  download: vi.fn(),
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  useRouter: () => ({ push: s.push, replace: s.replace }),
}));
vi.mock('@/context/authContext', () => ({
  useAuth: () => ({
    isAuthenticated: s.auth,
    isAuthenticating: false,
    requestSignIn: vi.fn(),
  }),
}));
vi.mock('@/context/globalContext', () => ({
  useWallet: () => ({
    user: {
      dRepClaimInfo: {
        dRepIDToClaimBech32: 'selected',
        dRepToBeClaimedJsonLd: s.published,
      },
    },
    setUserInfo: vi.fn(),
  }),
}));
vi.mock('@/lib/profileLimits', () => ({
  getProfileLimits: async () => PROFILE_LIMITS,
}));
vi.mock('@/lib/accountDrafts', () => ({
  draftOwner: () =>
    s.auth ? { stakeAddress: 'owner', network: s.ownerNetwork } : null,
}));
vi.mock('@/hooks/useProfileDraft', () => ({
  useProfileDraft: () => ({
    ready: true,
    draft: s.draft,
    save: s.save,
    retire: s.retire,
  }),
}));
vi.mock('@/services/requests/getSingleDrepViaVoterId', () => ({
  getSingleDRepViaVoterId: async () => {
    s.refetch();
    if (s.fail) throw new Error('offline');
    return s.result;
  },
}));
vi.mock('@/constants/urls', () => ({
  CONFIGURED_NETWORK_ID: 0,
  CONFIGURED_NETWORK_NAME: 'Preview',
}));
vi.mock('@/lib/jsonutils', () => ({ downloadJson: s.download }));
vi.mock('@/components/atoms/SubmitMetadataModal', () => ({
  default: ({ data }: { data?: { jsonHash: string } }) => (
    <div data-testid="hosting">Hosting {data?.jsonHash}</div>
  ),
}));
beforeEach(() => {
  vi.clearAllMocks();
  s.auth = true;
  s.ownerNetwork = 0;
  s.fail = false;
  s.draft = {
    values: { givenName: 'Ada', objectives: 'New' },
    baseHash: 'base',
    savedAt: 1,
  };
  s.result = { metadata: { hash: 'base', json_metadata: s.published } };
  s.save.mockResolvedValue(s.draft);
});
test('readable summary precedes consequences and one Continue; no hosting on arrival', async () => {
  const { container } = renderUi(<Review />);
  expect(
    await screen.findByRole('heading', { name: 'Changes to your profile' }),
  ).toBeVisible();
  expect(screen.getByText('Old')).toBeVisible();
  expect(screen.getByText('Old')).toHaveAttribute('translate', 'no');
  expect(screen.getByText('Old')).toHaveAttribute('lang', '');
  expect(screen.getByText('New')).toHaveAttribute('translate', 'no');
  expect(screen.getByText('New')).toBeVisible();
  // Unchanged and blank fields stay out of the changeset.
  expect(screen.queryByText(/unchanged/i)).toBeNull();
  expect(screen.queryByText('Unchanged fields')).toBeNull();
  expect(screen.getAllByRole('button', { name: 'Continue' })).toHaveLength(1);
  expect(screen.queryByTestId('hosting')).not.toBeInTheDocument();
  await expectNoAxeViolations(container);
});
test('equal documents have no Continue and never navigate to success', async () => {
  s.draft.values = { givenName: { '@value': 'Ada' }, objectives: 'Old' };
  renderUi(<Review />);
  expect(
    await screen.findByRole('heading', { name: 'No changes to publish' }),
  ).toBeVisible();
  expect(
    screen.queryByRole('button', { name: 'Continue' }),
  ).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Back to profile' })).toHaveAttribute(
    'href',
    '/en/dreps/selected',
  );
  expect(s.push).not.toHaveBeenCalled();
});
test('missing draft redirects to Edit, not a review of context metadata', async () => {
  s.draft = null;
  renderUi(<Review />);
  await waitFor(() =>
    expect(s.replace).toHaveBeenCalledWith(
      '/en/dreps/workflow/profile/update/step1',
    ),
  );
  expect(screen.queryByText('Old')).not.toBeInTheDocument();
});
test('changed published hash blocks Continue until explicit current-version review', async () => {
  s.result = {
    metadata: {
      hash: 'new-base',
      json_metadata: { body: { givenName: 'Ada', objectives: 'Someone else' } },
    },
  };
  renderUi(<Review />);
  expect(
    await screen.findByRole('heading', {
      name: 'This profile changed since you started',
    }),
  ).toBeVisible();
  expect(
    screen.queryByRole('button', { name: 'Continue' }),
  ).not.toBeInTheDocument();
  fireEvent.click(
    screen.getByRole('button', { name: 'Review against current details' }),
  );
  await waitFor(() =>
    expect(s.save).toHaveBeenCalledWith(
      expect.objectContaining({ baseHash: 'new-base' }),
    ),
  );
});
test('prepares only on Continue, refetches the anchor and invalidates hosting on edit', async () => {
  const { rerender } = renderUi(<Review />);
  fireEvent.click(await screen.findByRole('button', { name: 'Continue' }));
  expect(await screen.findByTestId('hosting')).toHaveTextContent(
    /[a-f0-9]{64}/,
  );
  expect(s.refetch.mock.calls.length).toBeGreaterThanOrEqual(2);
  s.draft = {
    ...s.draft,
    values: { ...s.draft.values, objectives: 'Edited' },
    savedAt: 2,
  };
  rerender(
    <NextIntlClientProvider locale="en" messages={messages}>
      <Review />
    </NextIntlClientProvider>,
  );
  expect(screen.queryByTestId('hosting')).not.toBeInTheDocument();
});
test('an unavailable or malformed anchor response fails closed', async () => {
  s.result = { metadata: { json_metadata: s.published } };
  renderUi(<Review />);
  expect(
    await screen.findByRole('heading', {
      name: 'Could not check the published profile',
    }),
  ).toBeVisible();
  expect(
    screen.queryByRole('button', { name: 'Continue' }),
  ).not.toBeInTheDocument();
});
test('wrong network and ended session expose no draft values', () => {
  s.ownerNetwork = 1;
  const { rerender } = renderUi(<Review />);
  expect(screen.queryByText('New')).not.toBeInTheDocument();
  s.auth = false;
  rerender(
    <NextIntlClientProvider locale="en" messages={messages}>
      <Review />
    </NextIntlClientProvider>,
  );
  expect(screen.queryByText('New')).not.toBeInTheDocument();
});

test('an agent can discover and activate the single Continue action', async () => {
  const agent = createAgent();
  renderUi(<Review />);
  await screen.findByRole('button', { name: 'Continue' });
  const components = agent
    .snapshot()
    .filter((e) => !e.offPage && e.component !== 'more');
  for (const entry of components) expect(entry.label).toBeTruthy();
  expect(components.map((e) => e.label)).toContain('Continue');
  await act(async () => {
    const result = await agent.act({
      steps: [{ ref: 'Continue', action: 'press' }],
    });
    expect(result).toMatchObject({ ok: true });
  });
  expect(await screen.findByTestId('hosting')).toBeVisible();
});
test('an anchor changing during Continue never opens hosting', async () => {
  renderUi(<Review />);
  const button = await screen.findByRole('button', { name: 'Continue' });
  s.result = {
    metadata: { hash: 'changed-after-arrival', json_metadata: s.published },
  };
  fireEvent.click(button);
  expect(
    await screen.findByRole('heading', {
      name: 'This profile changed since you started',
    }),
  ).toBeVisible();
  expect(screen.queryByTestId('hosting')).not.toBeInTheDocument();
});
test('the session can end and resume without retiring the saved draft', async () => {
  const { rerender } = renderUi(<Review />);
  await screen.findByRole('button', { name: 'Continue' });
  const draft = s.draft;
  s.auth = false;
  rerender(
    <NextIntlClientProvider locale="en" messages={messages}>
      <Review />
    </NextIntlClientProvider>,
  );
  expect(
    screen.getByRole('heading', { name: 'Your session has ended' }),
  ).toBeVisible();
  s.auth = true;
  rerender(
    <NextIntlClientProvider locale="en" messages={messages}>
      <Review />
    </NextIntlClientProvider>,
  );
  expect(await screen.findByText('New')).toBeVisible();
  expect(s.draft).toBe(draft);
  expect(s.retire).not.toHaveBeenCalled();
});

test('invalid stored metadata stays on Review and cannot reach hosting', async () => {
  s.draft.values.email = 'invalid';
  renderUi(<Review />);
  expect(
    await screen.findByRole('heading', { name: 'Some values need attention' }),
  ).toBeVisible();
  expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled();
  expect(screen.queryByTestId('hosting')).not.toBeInTheDocument();
});

test('a failed conflict acknowledgement cannot unlock Continue or overwrite the draft', async () => {
  s.result = { metadata: { hash: 'new-base', json_metadata: s.published } };
  s.save.mockResolvedValueOnce(null);
  renderUi(<Review />);
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Review against current details',
    }),
  );
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'could not be saved',
  );
  expect(
    screen.queryByRole('button', { name: 'Continue' }),
  ).not.toBeInTheDocument();
  expect(s.draft.baseHash).toBe('base');
});
test('a conflict with no remaining changes shows no empty change list', async () => {
  s.draft.values = { givenName: 'Ada', objectives: 'Old' };
  s.result = { metadata: { hash: 'new-anchor', json_metadata: s.published } };
  renderUi(<Review />);
  expect(
    await screen.findByRole('heading', {
      name: 'This profile changed since you started',
    }),
  ).toBeVisible();
  expect(
    screen.queryByRole('heading', { name: 'Changes to your profile' }),
  ).not.toBeInTheDocument();
});
test('the review download is the exact document Continue would prepare', async () => {
  renderUi(<Review />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Download full document' }),
  );
  const [document, name] = s.download.mock.calls.at(-1)!;
  expect(name).toBe('profile-review');
  expect(document.body).toEqual({ givenName: 'Ada', objectives: 'New' });
  expect(document.authors).toEqual([]);
});
test('a removed field says so, and an added field shows no empty Before', async () => {
  s.result = {
    metadata: {
      hash: 'base',
      json_metadata: { body: { givenName: 'Ada', objectives: 'Old' } },
    },
  };
  s.draft = {
    values: { givenName: 'Ada', objectives: '', bio: 'Fresh bio' },
    baseHash: 'base',
    savedAt: 1,
  };
  renderUi(<Review />);
  expect(
    await screen.findByRole('heading', { name: 'Changes to your profile' }),
  ).toBeVisible();
  const objectives = screen.getByText('Objectives').closest('div')!;
  expect(objectives).toHaveTextContent('Old');
  expect(objectives).toHaveTextContent('Removed');
  const bio = screen.getByText('Biography').closest('div')!;
  expect(bio).toHaveTextContent('Fresh bio');
  expect(bio).not.toHaveTextContent('Before');
});
