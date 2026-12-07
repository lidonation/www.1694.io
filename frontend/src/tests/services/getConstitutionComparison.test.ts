import { afterEach, expect, test, vi } from 'vitest';
import history from '../../../cypress/fixtures/constitution/mainnet-matched.json';
import { getConstitutionComparison } from '@/services/requests/getConstitutionComparison';

vi.mock('@/constants/urls', () => ({
  urls: { baseServerUrl: 'https://api.example.test/api' },
}));
afterEach(() => vi.unstubAllGlobals());

const checked = (version: (typeof history.versions)[number]) => ({
  ...version,
  textCheck: 'match',
  textSource: null,
});
const result = {
  state: 'no_differences',
  from: checked(history.versions[3]),
  to: checked(history.versions[0]),
  unavailable: [],
  sections: [],
  changeCount: 0,
  counts: { changed: 0, removed: 0, added: 0, moved: 0 },
};

test('asks the public API for the ordered pair without credentials', async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json(result));
  vi.stubGlobal('fetch', fetch);
  expect(await getConstitutionComparison('1.0', '2.4')).toEqual(result);
  const [url, options] = fetch.mock.calls[0];
  expect(url.href).toBe(
    'https://api.example.test/api/constitution/compare?from=1.0&to=2.4',
  );
  expect(options.credentials).toBe('omit');
});

test('rejects a response for a different pair and an unrecognized state', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(Response.json(result))
      .mockResolvedValueOnce(Response.json({ ...result, state: 'different' })),
  );
  await expect(
    getConstitutionComparison('2.4', '1.0'),
  ).resolves.toBeUndefined();
  await expect(
    getConstitutionComparison('1.0', '2.4'),
  ).resolves.toBeUndefined();
});
