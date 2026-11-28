import 'fake-indexeddb/auto';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { setDraftOwner } from '@/lib/accountDrafts';
import { openDB } from 'idb';
import {
  PROFILE_DRAFT_SCHEMA_VERSION,
  loadProfileDraft,
  saveProfileDraft,
} from '@/lib/profileDraft';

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
vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }));
vi.mock('@/lib/profileLimits', () => ({
  profileFormResolver: async (values: unknown) => ({ values, errors: {} }),
}));
vi.mock('@/components/atoms/CopyToClipboard', () => ({ default: () => null }));
vi.mock('@/components/molecules/UpdateProfileForm', () => ({
  default: ({ register, setProfileUrl }) => (
    <>
      <input aria-label="Name" {...register('profileName')} />
      <input aria-label="Objectives" {...register('objectives')} />
      <button
        type="button"
        onClick={() =>
          setProfileUrl(
            'profileUrl',
            new File(['picture'], 'me.png', { type: 'image/png' }),
          )
        }
      >
        Choose picture
      </button>
      <button type="submit">Save draft</button>
    </>
  ),
}));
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
  fireEvent.click(screen.getByText('Choose picture'));
  expect(screen.getByRole('status')).toHaveTextContent('Unsaved changes');

  fireEvent.click(screen.getByText('Save draft'));
  await waitFor(() =>
    expect(screen.getByRole('status')).toHaveTextContent(/^Saved at /),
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
    expect(screen.getByRole('status')).toHaveTextContent('Saving failed'),
  );
  expect(screen.getByRole('status')).not.toHaveTextContent('Saved at');
  expect(s.error).toHaveBeenCalledWith(expect.stringContaining('failed'));
  expect(s.success).not.toHaveBeenCalled();
  expect(screen.getByLabelText('Name')).toHaveValue('Unsaved name');
  expect(await loadProfileDraft(scope())).toBeNull();

  fireEvent.click(
    screen.getByRole('button', { name: 'Download these values as a file' }),
  );
  const file = JSON.parse(await download.mock.calls[0][0].text());
  expect(file).toEqual({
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
  expect(screen.getByRole('status')).toBeEmptyDOMElement();
});

test('drafts from before 2.0 are not restored and raise no notice', async () => {
  localStorage.setItem('isUpdating', 'true');
  localStorage.setItem('account-draft:1:stakeA:isUpdating', 'true');
  render(<UpdateProfile />);
  expect(await name()).toHaveValue('Published name');
  expect(screen.getByRole('status')).toBeEmptyDOMElement();
  expect(s.success).not.toHaveBeenCalled();
});

test('work typed after the last save stays on top of the restored draft', async () => {
  // Written behind the store's back: a fresh page load has nothing in memory.
  await loadProfileDraft({ ...scope(), drepId: 'opens-the-database' });
  const db = await openDB('profile-drafts');
  await db.put(
    'drafts',
    { values: { givenName: 'Draft A name' }, baseHash: null, savedAt: 1 },
    [PROFILE_DRAFT_SCHEMA_VERSION, MAINNET, 'stakeA', drepId],
  );
  db.close();
  sessionStorage.setItem(
    `account-draft:${MAINNET}:stakeA:form:update-profile:${drepId}`,
    JSON.stringify({ profileName: 'Typed since name' }),
  );
  render(<UpdateProfile />);
  // The stored draft has loaded once its saved time is shown.
  await screen.findByText(/^Saved at/);
  expect(await name()).toHaveValue('Typed since name');
});

test('a picture kept in the draft survives work typed since the last save', async () => {
  await saveProfileDraft(scope(), {
    values: { givenName: 'Draft name' },
    image: new Blob(['picture'], { type: 'image/png' }),
    baseHash: null,
  });
  sessionStorage.setItem(
    `account-draft:${MAINNET}:stakeA:form:update-profile:${drepId}`,
    JSON.stringify({ profileName: 'Typed since name' }),
  );
  render(<UpdateProfile />);
  expect(await screen.findByDisplayValue('Typed since name')).toBeVisible();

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
  expect(screen.getByRole('status')).toHaveTextContent('Unsaved changes');

  fireEvent.click(screen.getByText('Save draft'));
  await waitFor(() =>
    expect(screen.getByRole('status')).not.toHaveTextContent('Unsaved changes'),
  );
  expect(await loadProfileDraft(scope())).toBeNull();
});
