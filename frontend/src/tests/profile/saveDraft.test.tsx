import 'fake-indexeddb/auto';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { renderUi as render } from '../components/ui/helpers';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { setDraftOwner } from '@/lib/accountDrafts';
import { loadProfileDraft, saveProfileDraft } from '@/lib/profileDraft';

const s = vi.hoisted(() => ({
  upload: vi.fn(),
  sign: vi.fn(),
  request: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
  claim: {} as Record<string, unknown>,
}));
vi.mock('@/services/requests/postAttachmentToIPFS', () => ({
  postAddAttachmentToIPFS: s.upload,
}));
vi.mock('@/services/axiosInstance', () => ({
  default: { get: s.request, post: s.request, put: s.request },
}));
vi.mock('@/context/globalContext', () => ({
  useWallet: () => ({
    user: { dRepClaimInfo: s.claim },
    wallet: { address: null },
    currentLocale: 'en',
    setUserInfo: vi.fn(),
    loginSignTransaction: s.sign,
  }),
}));
vi.mock('@/context/globalNotificationContext', () => ({
  useGlobalNotifications: () => ({
    addSuccessAlert: s.success,
    addErrorAlert: s.error,
  }),
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock('@/hooks/useUnsavedChanges', () => ({
  useUnsavedChanges: () => ({ markSaved: vi.fn() }),
}));
vi.mock('@/lib/profileLimits', async (original) => ({
  ...(await original<typeof import('@/lib/profileLimits')>()),
  getProfileLimits: async () => ({
    ...(await import('../../../../backend/src/common/profile-limits'))
      .PROFILE_LIMITS,
  }),
}));
vi.mock('@/components/atoms/CopyToClipboard', () => ({ default: () => null }));
import UpdateProfile from '@/components/organisms/UpdateProfile';

const MAINNET = 1;
const published = {
  body: { givenName: 'Published name', objectives: 'Published objectives' },
};
let drepSeed = 0;
let drepId = '';
const scope = (stakeAddress = 'stakeA') => ({
  stakeAddress,
  drepId,
  network: MAINNET,
});
const name = () => screen.findByDisplayValue(/name$/);

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  drepId = `drep1save${++drepSeed}`;
  s.claim = {
    dRepIDToClaimBech32: drepId,
    dRepToBeClaimedJsonLd: published,
    dRepToBeClaimedJsonLdHash: 'published-hash',
    hasLoadedClaimMetadata: true,
  };
  setDraftOwner('stakeA', MAINNET);
  vi.stubGlobal('fetch', s.request);
  // jsdom files are not Node blobs, which Node's object URLs require.
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:preview');
  vi.spyOn(URL, 'revokeObjectURL').mockReturnValue(undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test('Save draft stores the values and the picture on this device, with no upload, request or signature', async () => {
  render(<UpdateProfile />);
  fireEvent.change(await name(), { target: { value: 'Draft name' } });
  fireEvent.change(screen.getByLabelText(/Picture/), {
    target: { files: [new File(['picture'], 'p.png', { type: 'image/png' })] },
  });
  expect(
    screen.getByRole('status', { name: 'Draft status' }),
  ).toHaveTextContent('Unsaved changes');

  fireEvent.click(screen.getByText('Save draft'));
  await waitFor(() =>
    expect(
      screen.getByRole('status', { name: 'Draft status' }),
    ).toHaveTextContent(/^Saved at /),
  );

  expect(s.upload).not.toHaveBeenCalled();
  expect(s.request).not.toHaveBeenCalled();
  expect(s.sign).not.toHaveBeenCalled();
  const draft = await loadProfileDraft(scope());
  expect(draft).toMatchObject({
    values: { givenName: 'Draft name', objectives: 'Published objectives' },
    baseHash: 'published-hash',
  });
  expect(draft.image).toBeDefined();
  expect(draft.values).not.toHaveProperty('image');
  expect(screen.getByText(/kept on this browser only/)).toBeVisible();
});

test('a failed write says so, offers a download, and leaves the form as it was', async () => {
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => {
    throw new DOMException('Storage is full', 'QuotaExceededError');
  });
  const download = vi.fn();
  vi.spyOn(URL, 'createObjectURL').mockImplementation((file: Blob) => {
    download(file);
    return 'blob:draft';
  });
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(
    () => undefined,
  );
  render(<UpdateProfile />);
  fireEvent.change(await name(), { target: { value: 'Unsaved name' } });
  fireEvent.click(screen.getByText('Save draft'));

  await waitFor(() =>
    expect(
      screen.getByRole('status', { name: 'Draft status' }),
    ).toHaveTextContent('Saving failed'),
  );
  expect(
    screen.getByRole('status', { name: 'Draft status' }),
  ).not.toHaveTextContent('Saved at');
  expect(screen.getByText(/Saving failed/)).toBeVisible();
  expect(s.success).not.toHaveBeenCalled();
  expect(screen.getByLabelText('Name (required)')).toHaveValue('Unsaved name');
  expect(await loadProfileDraft(scope())).toBeNull();

  fireEvent.click(
    screen.getByRole('button', { name: 'Download these values as a file' }),
  );
  const file = JSON.parse(await download.mock.calls[0][0].text());
  expect(file).toMatchObject({
    givenName: 'Unsaved name',
    objectives: 'Published objectives',
  });
});

test("Edit restores only the signed-in account's draft and otherwise opens from the published profile", async () => {
  await saveProfileDraft(scope(), {
    values: { givenName: 'Draft A name' },
    baseHash: 'published-hash',
  });
  const first = render(<UpdateProfile />);
  expect(await name()).toHaveValue('Draft A name');
  first.unmount();

  setDraftOwner('stakeB', MAINNET);
  render(<UpdateProfile />);
  expect(await name()).toHaveValue('Published name');
  expect(
    screen.getByRole('status', { name: 'Draft status' }),
  ).toHaveTextContent('No unsaved changes');
});

test('drafts from before 2.0 are not restored and raise no notice', async () => {
  localStorage.setItem('isUpdating', 'true');
  localStorage.setItem('account-draft:1:stakeA:isUpdating', 'true');
  render(<UpdateProfile />);
  expect(await name()).toHaveValue('Published name');
  expect(
    screen.getByRole('status', { name: 'Draft status' }),
  ).toHaveTextContent('No unsaved changes');
  expect(s.success).not.toHaveBeenCalled();
});

test('Edit reads only the scoped profile store, not retired per-field session storage', async () => {
  await saveProfileDraft(scope(), {
    values: { givenName: 'Draft A name' },
    baseHash: null,
  });
  sessionStorage.setItem(
    `account-draft:${MAINNET}:stakeA:form:update-profile:${drepId}`,
    JSON.stringify({ profileName: 'Retired typed copy' }),
  );
  render(<UpdateProfile />);
  expect(await name()).toHaveValue('Draft A name');
});

test('a picture kept in the draft survives work typed since the last save', async () => {
  await saveProfileDraft(scope(), {
    values: { givenName: 'Draft name' },
    image: new (await import('node:buffer')).Blob(['picture'], {
      type: 'image/png',
    }) as unknown as Blob,
    baseHash: null,
  });
  render(<UpdateProfile />);
  fireEvent.change(await name(), { target: { value: 'Typed since name' } });

  fireEvent.click(screen.getByText('Save draft'));
  await waitFor(async () =>
    expect((await loadProfileDraft(scope()))?.values.givenName).toBe(
      'Typed since name',
    ),
  );
  expect((await loadProfileDraft(scope()))?.image).toBeDefined();
});

test('saving a form that matches the published profile does not leave it marked unsaved', async () => {
  render(<UpdateProfile />);
  const field = await name();
  fireEvent.change(field, { target: { value: 'Changed name' } });
  fireEvent.change(field, { target: { value: 'Published name' } });
  expect(
    screen.getByRole('status', { name: 'Draft status' }),
  ).not.toHaveTextContent('Unsaved changes');

  fireEvent.click(screen.getByText('Save draft'));
  await waitFor(() =>
    expect(
      screen.getByRole('status', { name: 'Draft status' }),
    ).not.toHaveTextContent('Unsaved changes'),
  );
  expect(await loadProfileDraft(scope())).toBeNull();
});

test('Advanced and raw edits share one value, preserve unknown objects and reach Review without upload/signing', async () => {
  s.claim = {
    ...s.claim,
    dRepToBeClaimedJsonLd: {
      '@context': { custom: 'https://example.org/custom' },
      body: {
        givenName: { '@value': 'Published name' },
        bio: 'A bio',
        nested: { n: [null, true] },
      },
    },
  };
  render(<UpdateProfile />);
  const field = await screen.findByLabelText('Name (required)');
  const advanced = screen.getByText('Advanced').closest('details')!;
  expect(advanced).not.toHaveAttribute('open');
  fireEvent.click(screen.getByText('Advanced'));
  fireEvent.change(field, { target: { value: 'Form name' } });
  fireEvent.click(screen.getByRole('button', { name: 'Edit as JSON-LD' }));
  const raw = screen.getByRole('textbox', {
    name: 'JSON-LD document',
  }) as HTMLTextAreaElement;
  const document = JSON.parse(raw.value);
  expect(document.body.givenName).toBe('Form name');
  expect(document.body.nested).toEqual({ n: [null, true] });
  document.body.givenName = { '@value': 'Raw name', '@language': 'en' };
  document.body.bio = { '@value': 'Edited biography' };
  fireEvent.change(raw, { target: { value: JSON.stringify(document) } });
  fireEvent.click(
    screen.getByRole('button', { name: 'Apply JSON-LD changes' }),
  );
  await waitFor(() =>
    expect(screen.getByLabelText('Name (required)')).toHaveValue('Raw name'),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
  await waitFor(() =>
    expect(
      screen.getByRole('status', { name: 'Draft status' }),
    ).toHaveTextContent(/^Saved at /),
  );
  const saved = await loadProfileDraft(scope());
  expect(saved?.values).toEqual(document.body);
  expect(saved?.sourceDocument?.['@context']).toEqual(document['@context']);
  expect(s.upload).not.toHaveBeenCalled();
  expect(s.sign).not.toHaveBeenCalled();
  expect(s.request).not.toHaveBeenCalled();
});

test('invalid extra JSON and invalid raw schema never reach a saved draft; Cancel raw retains preceding form edits', async () => {
  s.claim = {
    ...s.claim,
    dRepToBeClaimedJsonLd: {
      body: { givenName: 'Published name', bio: 'A bio' },
    },
  };
  render(<UpdateProfile />);
  const field = await screen.findByLabelText('Name (required)');
  fireEvent.click(screen.getByText('Advanced'));
  fireEvent.change(field, { target: { value: 'Form kept' } });
  fireEvent.click(screen.getByRole('button', { name: 'Edit as JSON-LD' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'JSON-LD document' }), {
    target: { value: '{"body":{"givenName":false}}' },
  });
  fireEvent.click(
    screen.getByRole('button', { name: 'Apply JSON-LD changes' }),
  );
  expect(await screen.findByRole('alert')).toHaveTextContent('body.givenName');
  expect(await loadProfileDraft(scope())).toBeNull();
  fireEvent.click(
    screen.getByRole('button', { name: 'Cancel JSON-LD editing' }),
  );
  expect(screen.getByLabelText('Name (required)')).toHaveValue('Form kept');
  fireEvent.change(screen.getByLabelText('bio (JSON value)'), {
    target: { value: '{broken' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Review changes' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'extra field contains invalid JSON',
  );
  expect(await loadProfileDraft(scope())).toBeNull();
});

test('an explicit raw image replacement supersedes a previously selected local picture', async () => {
  render(<UpdateProfile />);
  await name();
  fireEvent.change(screen.getByLabelText(/Picture/), {
    target: { files: [new File(['picture'], 'p.png', { type: 'image/png' })] },
  });
  fireEvent.click(screen.getByText('Advanced'));
  fireEvent.click(screen.getByRole('button', { name: 'Edit as JSON-LD' }));
  const raw = screen.getByRole('textbox', {
    name: 'JSON-LD document',
  }) as HTMLTextAreaElement;
  const document = JSON.parse(raw.value);
  document.body.image = {
    contentUrl: 'https://example.org/raw.png',
    extension: 'keep',
  };
  fireEvent.change(raw, { target: { value: JSON.stringify(document) } });
  fireEvent.click(
    screen.getByRole('button', { name: 'Apply JSON-LD changes' }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
  await waitFor(() =>
    expect(
      screen.getByRole('status', { name: 'Draft status' }),
    ).toHaveTextContent(/^Saved at /),
  );
  const saved = await loadProfileDraft(scope());
  expect(saved?.values.image).toEqual(document.body.image);
  expect(saved?.image).toBeUndefined();
  expect(s.upload).not.toHaveBeenCalled();
});
