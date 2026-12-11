import { afterEach, describe, expect, test, vi } from 'vitest';
import matched from '../../../cypress/fixtures/constitution/mainnet-matched.json';
import previewMatched from '../../../cypress/fixtures/constitution/preview-matched.json';

const respond = (body: unknown, ok = true) =>
  vi.fn(async () => ({ ok, json: async () => body }) as Response);

async function load(network: 'mainnet' | 'preview', body: unknown, ok = true) {
  vi.resetModules();
  vi.stubEnv('NEXT_PUBLIC_BASE_URL_API', 'https://api.example.test');
  vi.stubEnv('NEXT_PUBLIC_NETWORK_ID', network === 'mainnet' ? '1' : '0');
  const fetch = respond(body, ok);
  vi.stubGlobal('fetch', fetch);
  const { getConstitutionHistory } =
    await import('@/services/requests/getConstitutionHistory');
  return { result: await getConstitutionHistory(), fetch };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('getConstitutionHistory', () => {
  test('reads GET /constitution from the configured API without credentials or cache', async () => {
    const { result, fetch } = await load('mainnet', matched);
    expect(result?.inForceVersionId).toBe('2.4');
    const [url, init] = fetch.mock.calls[0] as unknown as [URL, RequestInit];
    expect(String(url)).toBe('https://api.example.test/constitution');
    expect(init).toMatchObject({
      cache: 'no-store',
      redirect: 'error',
      headers: { Accept: 'application/json' },
    });
    expect(init.credentials).toBe('omit');
  });

  test('a Preview site keeps its own history', async () => {
    const { result } = await load('preview', previewMatched);
    expect(result?.network).toBe('preview');
  });

  test('a Preview site refuses a mainnet answer instead of falling back to it', async () => {
    const { result } = await load('preview', matched);
    expect(result).toBeUndefined();
  });

  test('a failed or malformed response is undefined, never an empty history', async () => {
    expect((await load('mainnet', matched, false)).result).toBeUndefined();
    expect(
      (await load('mainnet', { ...matched, versions: 'x' })).result,
    ).toBeUndefined();
  });
});
