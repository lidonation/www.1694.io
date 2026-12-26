import { beforeEach, expect, test, vi } from 'vitest';
import history from '../../../cypress/fixtures/constitution/mainnet-matched.json';
import { constitutionHistorySchema } from '@/lib/constitutionHistory';
import { getConstitutionText } from '@/services/requests/getConstitutionText';

vi.mock('@/constants/urls', () => ({
  urls: { baseServerUrl: 'https://api.example.test/api' },
}));
const version = constitutionHistorySchema.parse(history).versions[0];
const text = {
  title: null,
  parts: [
    { slug: 'article-i', title: 'ARTICLE I', label: 'Article I', sections: [] },
  ],
};
const fetch = vi.fn();
beforeEach(() => {
  vi.stubGlobal('fetch', fetch);
  fetch.mockReset();
});

test('loads the selected version without a shared fetch cache', async () => {
  fetch.mockResolvedValue(
    Response.json({
      ...version,
      text,
      textSource: 'ipfs.2lovelaces.com',
      textCheck: 'mismatch',
    }),
  );
  expect(await getConstitutionText(version)).toEqual({
    text,
    textSource: 'ipfs.2lovelaces.com',
    textCheck: 'mismatch',
  });
  expect(fetch).toHaveBeenCalledWith(
    new URL('https://api.example.test/api/constitution/versions/2.4'),
    expect.objectContaining({ cache: 'no-store', credentials: 'omit' }),
  );
});

test('loads a version that goes by its governance action ID', async () => {
  const id = version.actionId!;
  fetch.mockResolvedValue(
    Response.json({
      ...version,
      id,
      text,
      textSource: null,
      textCheck: 'match',
    }),
  );
  expect(await getConstitutionText({ ...version, id })).toMatchObject({ text });
  expect(fetch.mock.calls[0][0].pathname).toBe(
    `/api/constitution/versions/${id}`,
  );
});

test('discards a response for a different on-chain anchor', async () => {
  fetch.mockResolvedValue(
    Response.json({
      ...version,
      anchor: { ...version.anchor, hash: 'changed' },
      text,
      textSource: 'ipfs.2lovelaces.com',
      textCheck: 'match',
    }),
  );
  expect(await getConstitutionText(version)).toBeUndefined();
});

test('does not request unanchored versions or non-version paths', async () => {
  expect(await getConstitutionText({ ...version, id: '..' })).toBeUndefined();
  expect(
    await getConstitutionText({ ...version, anchor: null }),
  ).toBeUndefined();
  expect(fetch).not.toHaveBeenCalled();
});
