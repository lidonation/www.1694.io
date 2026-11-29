import 'fake-indexeddb/auto';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { createAgent } from '@ui-sdk/react/agent';
import { renderUi, expectNoAxeViolations } from '../components/ui/helpers';
import { setDraftOwner } from '@/lib/accountDrafts';
import { loadProfileDraft, saveProfileDraft } from '@/lib/profileDraft';
import { PROFILE_LIMITS } from '../../../../backend/src/common/profile-limits';
import UpdateProfile from '@/components/organisms/UpdateProfile';

const s = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  guard: {} as { dirty?: boolean },
  claim: {} as Record<string, unknown>,
  error: vi.fn(),
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  useRouter: () => ({ push: s.push, replace: s.replace }),
  usePathname: () => '/en/dreps/workflow/profile/update/step1',
}));
vi.mock('@/context/globalContext', () => ({
  useWallet: () => ({
    user: { dRepClaimInfo: s.claim },
    currentLocale: 'en',
    wallet: { address: 'wallet-address-must-not-be-used' },
    setUserInfo: vi.fn(),
  }),
}));
vi.mock('@/hooks/useUnsavedChanges', () => ({
  useUnsavedChanges: (options: object) => {
    s.guard = options;
    return { markSaved: vi.fn() };
  },
}));
vi.mock('@/context/globalNotificationContext', () => ({
  useGlobalNotifications: () => ({ addErrorAlert: s.error }),
}));
vi.mock('@/lib/profileLimits', async (original) => ({
  ...(await original<typeof import('@/lib/profileLimits')>()),
  getProfileLimits: async () => ({
    ...PROFILE_LIMITS,
    imageMimeTypes: [...PROFILE_LIMITS.imageMimeTypes],
    urlSchemes: [...PROFILE_LIMITS.urlSchemes],
  }),
}));
let seed = 0;
const scope = () => ({
  stakeAddress: 'stake-editor',
  network: 0,
  drepId: String(s.claim.dRepIDToClaimBech32),
});
const name = () => screen.findByLabelText(/Name.*required/i);
beforeEach(() => {
  seed++;
  setDraftOwner('stake-editor', 0);
  s.claim = {
    dRepIDToClaimBech32: `profile-edit-${seed}`,
    dRepToBeClaimedJsonLd: {
      body: {
        givenName: 'Published name',
        bio: 'Preserved bio',
        custom: 'preserved extension',
      },
    },
    dRepToBeClaimedJsonLdHash: 'hash',
    hasLoadedClaimMetadata: true,
  };
  s.push.mockClear();
  s.error.mockClear();
});

test('one page, optional payment is empty, and invalid submit focuses linked errors', async () => {
  const { container } = renderUi(<UpdateProfile />);
  await name();
  expect(screen.getByLabelText(/Payment address/)).toHaveValue('');
  expect(screen.getByText('Links', { selector: 'h2' })).toBeVisible();
  await expectNoAxeViolations(container);
  fireEvent.change(await name(), { target: { value: '   ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Review changes' }));
  const summary = await screen.findByRole('alert', {
    name: 'Check your details',
  });
  await waitFor(() => expect(summary).toHaveFocus());
  fireEvent.click(
    screen.getByRole('link', { name: /Profile name is required/ }),
  );
  await waitFor(() =>
    expect(screen.getByLabelText(/Name.*required/i)).toHaveFocus(),
  );
  expect(s.push).not.toHaveBeenCalled();
  await expectNoAxeViolations(container);
});
test('keeps duplicate labels, saves latest values before Review, and restores on return', async () => {
  const first = renderUi(<UpdateProfile />);
  fireEvent.change(await name(), { target: { value: '  New name  ' } });
  for (let n = 1; n <= 2; n++) {
    fireEvent.click(screen.getByRole('button', { name: 'Add link' }));
    fireEvent.change(screen.getByLabelText(`Link ${n} label`), {
      target: { value: 'Same label' },
    });
    fireEvent.change(screen.getByLabelText(`Link ${n} URL`), {
      target: { value: `https://example.org/${n}` },
    });
  }
  fireEvent.click(screen.getByRole('button', { name: 'Review changes' }));
  await waitFor(() =>
    expect(s.push).toHaveBeenCalledWith(
      '/en/dreps/workflow/profile/update/step4',
    ),
  );
  const stored = await loadProfileDraft(scope());
  expect(stored?.values).toMatchObject({
    givenName: 'New name',
    bio: 'Preserved bio',
    custom: 'preserved extension',
    references: [
      { label: 'Same label', uri: 'https://example.org/1' },
      { label: 'Same label', uri: 'https://example.org/2' },
    ],
  });
  expect(s.guard.dirty).toBe(false);
  first.unmount();
  renderUi(<UpdateProfile />);
  expect(await name()).toHaveValue('New name');
  expect(screen.getByLabelText('Link 2 URL')).toHaveValue(
    'https://example.org/2',
  );
});
test('picture selection validates locally without any network request or upload', async () => {
  const fetchSpy = vi.spyOn(globalThis, 'fetch');
  renderUi(<UpdateProfile />);
  await name();
  const field = screen.getByLabelText(/Picture/);
  fireEvent.change(field, {
    target: { files: [new File(['gif'], 'p.gif', { type: 'image/gif' })] },
  });
  expect(await screen.findByText('Choose a JPG or PNG image')).toBeVisible();
  expect(await loadProfileDraft(scope())).toBeNull();
  fireEvent.change(field, {
    target: {
      files: [
        new File([new Uint8Array(PROFILE_LIMITS.imageBytes + 1)], 'p.png', {
          type: 'image/png',
        }),
      ],
    },
  });
  // Same unit as the picture help text, never a raw byte count.
  expect(
    await screen.findByText(
      `Image must be at most ${PROFILE_LIMITS.imageBytes / 1_000_000} MB`,
    ),
  ).toBeVisible();
  fireEvent.change(field, {
    target: { files: [new File(['png'], 'p.png', { type: 'image/png' })] },
  });
  await waitFor(() =>
    expect(screen.queryByText(/Image must be at most/)).not.toBeInTheDocument(),
  );
  expect(fetchSpy).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
  await waitFor(async () =>
    expect((await loadProfileDraft(scope()))?.image).toBeDefined(),
  );
  fetchSpy.mockRestore();
});
test('failed draft writes do not navigate or clear unsaved work', async () => {
  renderUi(<UpdateProfile />);
  fireEvent.change(await name(), { target: { value: 'Unsaved name' } });
  const put = vi
    .spyOn(IDBObjectStore.prototype, 'put')
    .mockImplementation(() => {
      throw new DOMException('Full', 'QuotaExceededError');
    });
  fireEvent.click(screen.getByRole('button', { name: 'Review changes' }));
  await screen.findByText(/Saving failed/);
  expect(s.push).not.toHaveBeenCalled();
  expect(s.guard.dirty).toBe(true);
  expect(await name()).toHaveValue('Unsaved name');
  put.mockRestore();
});
test('restored draft has its timestamp and confirmed discard resets to published values', async () => {
  await saveProfileDraft(scope(), {
    values: { givenName: 'Restored name' },
    baseHash: 'hash',
  });
  renderUi(<UpdateProfile />);
  expect(await name()).toHaveValue('Restored name');
  expect(screen.getByText(/Draft restored/)).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Discard draft' }));
  expect(
    screen.getByRole('dialog', { name: 'Discard this draft?' }),
  ).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Discard saved draft' }));
  await waitFor(() =>
    expect(screen.getByLabelText(/Name.*required/i)).toHaveValue(
      'Published name',
    ),
  );
  expect(await loadProfileDraft(scope())).toBeNull();
});
test('every control has an agent-readable name', async () => {
  const agent = createAgent();
  renderUi(<UpdateProfile />);
  await name();
  const entries = agent
    .snapshot()
    .filter((entry) => !entry.offPage && entry.component !== 'more');
  for (const entry of entries)
    expect(entry.label, `${entry.component} has no label`).toBeTruthy();
  expect(entries.map((entry) => entry.label)).toEqual(
    expect.arrayContaining([
      'Name (required)',
      'Objectives (optional)',
      'Save draft',
      'Review changes',
      'Add link',
      'Cancel',
    ]),
  );
  expect(
    (
      await agent.act({
        steps: [
          { ref: 'Name (required)', action: 'setValue', args: ['Agent name'] },
        ],
      })
    ).ok,
  ).toBe(true);
  expect(await name()).toHaveValue('Agent name');
});

test('email, payment-network and unsafe URL errors describe the actual controls', async () => {
  renderUi(<UpdateProfile />);
  await name();
  fireEvent.click(screen.getByText('Advanced', { selector: 'summary' }));
  fireEvent.change(screen.getByLabelText('Email (optional)'), {
    target: { value: 'not-an-email' },
  });
  fireEvent.change(screen.getByLabelText('Payment address (optional)'), {
    target: { value: 'addr1wrongnetwork' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Add link' }));
  fireEvent.change(screen.getByLabelText('Link 1 label'), {
    target: { value: 'Unsafe' },
  });
  fireEvent.change(screen.getByLabelText('Link 1 URL'), {
    target: { value: 'javascript:alert(1)' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Review changes' }));
  await screen.findByRole('alert', { name: 'Check your details' });
  for (const label of [
    'Email (optional)',
    'Payment address (optional)',
    'Link 1 URL',
  ])
    expect(screen.getByLabelText(label)).toHaveAttribute(
      'aria-invalid',
      'true',
    );
  expect(s.push).not.toHaveBeenCalled();
});
test('an eighth link is reported at the Links section instead of silently dropping one', async () => {
  s.claim.dRepToBeClaimedJsonLd = {
    body: {
      givenName: 'Published name',
      references: Array.from({ length: 8 }, (_, i) => ({
        label: `Link ${i}`,
        uri: `https://example.org/${i}`,
      })),
    },
  };
  renderUi(<UpdateProfile />);
  await name();
  fireEvent.click(screen.getByRole('button', { name: 'Review changes' }));
  await screen.findByRole('alert', { name: 'Check your details' });
  const error = screen.getByRole('link', {
    name: 'Use at most 7 links of each kind',
  });
  fireEvent.click(error);
  await waitFor(() =>
    expect(document.getElementById('references')).toHaveFocus(),
  );
  expect(screen.getAllByRole('button', { name: /Remove link/ })).toHaveLength(
    8,
  );
  expect(s.push).not.toHaveBeenCalled();
});
