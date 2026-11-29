import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import SubmitMetadataModal from '@/components/atoms/SubmitMetadataModal';

const s = vi.hoisted(() => ({
  upload: vi.fn(),
  sign: vi.fn(),
  save: vi.fn(),
  download: vi.fn(),
  draft: null as null | Record<string, unknown>,
}));
vi.mock('@/services/requests/postAttachmentToIPFS', () => ({
  postAddAttachmentToIPFS: s.upload,
}));
vi.mock('@/hooks/useProfileDraft', () => ({
  useProfileDraft: () => ({ draft: s.draft, ready: true, save: s.save }),
}));
vi.mock('@/lib/jsonutils', () => ({ downloadJson: s.download }));
vi.mock('@/context/globalContext', () => ({
  useWallet: () => ({
    user: { dRepClaimInfo: {}, dRepProfilesClaimed: [] },
    wallet: {},
    loginSignTransaction: s.sign,
  }),
}));
vi.mock('@/context/globalNotificationContext', () => ({
  useGlobalNotifications: () => ({
    addErrorAlert: vi.fn(),
    addSuccessAlert: vi.fn(),
  }),
}));
vi.mock('@/components/atoms/modal/ModalWrapper', () => ({
  ModalWrapper: ({ children }) => <div>{children}</div>,
}));

const values = { givenName: 'Ada', objectives: 'Decentralise' };
const mount = () =>
  render(
    <SubmitMetadataModal
      onClose={vi.fn()}
      onSuccessfulSubmit={vi.fn()}
      metadataType="drepUpdate"
      drepId="drep1x"
    />,
  );
const downloaded = async () => {
  fireEvent.click((await screen.findByAltText('download')).closest('button')!);
  return s.download.mock.calls.at(-1)![0];
};

beforeEach(() => {
  vi.clearAllMocks();
  s.upload.mockResolvedValue({ ipfs_hash: 'bafyPicture' });
  s.save.mockResolvedValue({});
});

test('the file to publish is built from the draft without asking the wallet to sign', async () => {
  s.draft = { values, baseHash: 'base' };
  mount();
  const document = await downloaded();
  expect(document.body).toMatchObject({
    givenName: 'Ada',
    objectives: 'Decentralise',
  });
  expect(document.authors).toEqual([]);
  expect(s.sign).not.toHaveBeenCalled();
  expect(s.upload).not.toHaveBeenCalled();
});

test('a new picture is uploaded only by the explicit action, once, before the file exists', async () => {
  const image = new File(['picture'], 'me.png', { type: 'image/png' });
  s.draft = { values, image, baseHash: 'base' };
  mount();
  const prepare = await screen.findByRole('button', {
    name: 'Upload picture and prepare file',
  });
  expect(screen.getByText(/uploads it to IPFS/)).toBeVisible();
  expect(screen.queryByAltText('download')).toBeNull();
  expect(s.upload).not.toHaveBeenCalled();

  fireEvent.click(prepare);
  fireEvent.click(prepare);
  const document = await downloaded();
  expect(s.upload).toHaveBeenCalledOnce();
  expect(document.body.image.contentUrl).toMatch(/\/ipfs\/bafyPicture$/);
  expect(document.body.image.sha256).toMatch(/^[0-9a-f]{64}$/);
  expect(document.body.image['@type']).toBe('ImageObject');
  // The draft now points at the upload instead of holding the file.
  await waitFor(() => expect(s.save).toHaveBeenCalledOnce());
  expect(s.save.mock.calls[0][0].values.image.contentUrl).toBe(
    document.body.image.contentUrl,
  );
  expect(s.save.mock.calls[0][0]).not.toHaveProperty('image');
});

test('with no draft there is nothing to publish', async () => {
  s.draft = null;
  mount();
  expect(await screen.findByRole('status')).toHaveTextContent(
    'No changes to publish.',
  );
});

test('review handoff downloads the exact reviewed bytes, not a rebuilt draft', async () => {
  s.draft = { values, baseHash: 'base' };
  const reviewed = {
    body: { givenName: 'Reviewed', extra: { nested: [1, 2] } },
    authors: [],
  };
  render(
    <SubmitMetadataModal
      onClose={vi.fn()}
      onSuccessfulSubmit={vi.fn()}
      metadataType="drepUpdate"
      drepId="drep1x"
      data={{ jsonld: reviewed, jsonHash: 'reviewed-hash' }}
    />,
  );
  expect(await downloaded()).toEqual(reviewed);
  expect(s.upload).not.toHaveBeenCalled();
});

test('a reviewed picture upload keeps the reviewed envelope and leaves the saved draft intact', async () => {
  s.draft = {
    values,
    image: new File(['picture'], 'me.png', { type: 'image/png' }),
    baseHash: 'base',
  };
  const reviewed = {
    '@context': { custom: 'https://example.org/context' },
    body: { givenName: 'Reviewed', custom: { nested: [1, 2] } },
    authors: [],
  };
  render(
    <SubmitMetadataModal
      onClose={vi.fn()}
      onSuccessfulSubmit={vi.fn()}
      metadataType="drepUpdate"
      drepId="drep1x"
      data={{ jsonld: reviewed, jsonHash: 'pending-picture' }}
    />,
  );
  expect(s.upload).not.toHaveBeenCalled();
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Upload picture and prepare file',
    }),
  );
  const document = await downloaded();
  expect(document['@context']).toEqual(reviewed['@context']);
  expect(document.body.custom).toEqual(reviewed.body.custom);
  expect(document.body.givenName).toBe('Reviewed');
  expect(document.body.image.contentUrl).toMatch(/\/ipfs\/bafyPicture$/);
  expect(s.save).not.toHaveBeenCalled();
});

test('a reviewed picture upload defines the image term in an explicit source context', async () => {
  s.draft = {
    values,
    image: new File(['picture'], 'me.png', { type: 'image/png' }),
    baseHash: 'base',
  };
  const reviewed = {
    '@context': {
      CIP119: 'https://example.org/cip119#',
      body: {
        '@id': 'CIP119:body',
        '@context': { givenName: 'CIP119:givenName' },
      },
    },
    body: { givenName: 'Reviewed' },
    authors: [],
  };
  render(
    <SubmitMetadataModal
      onClose={vi.fn()}
      onSuccessfulSubmit={vi.fn()}
      metadataType="drepUpdate"
      drepId="drep1x"
      data={{ jsonld: reviewed, jsonHash: 'pending-picture' }}
    />,
  );
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Upload picture and prepare file',
    }),
  );
  const document = await downloaded();
  const terms = document['@context'].body['@context'];
  expect(terms.givenName).toBe('CIP119:givenName');
  expect(terms.image['@id']).toBe('CIP119:image');
  expect(document.body.image.contentUrl).toMatch(/\/ipfs\/bafyPicture$/);
});
