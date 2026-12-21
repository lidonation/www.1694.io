import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearUnverifiedDrepNames,
  unverifiedDrepName,
} from './unverified-drep-name';

const fetcherFor = (document: unknown) => ({
  fetch: vi.fn(() => Promise.resolve(Buffer.from(JSON.stringify(document)))),
});

describe('unverifiedDrepName', () => {
  beforeEach(() => clearUnverifiedDrepNames());

  it('reads only givenName from the document at the anchor', async () => {
    const fetcher = fetcherFor({
      body: { givenName: { '@value': ' Everstake ' }, motivations: 'x' },
    });
    await expect(
      unverifiedDrepName(fetcher, 'https://example.test/a.json'),
    ).resolves.toBe('Everstake');
  });

  it('strips control characters and caps the length', async () => {
    const fetcher = fetcherFor({
      body: { givenName: `Ever‮stake${'x'.repeat(200)}` },
    });
    const name = await unverifiedDrepName(fetcher, 'https://example.test/b');
    expect(name?.startsWith('Everstake')).toBe(true);
    expect(name).toHaveLength(80);
  });

  it.each([
    ['no body', {}],
    ['a blank name', { body: { givenName: '  ' } }],
    ['a non-text name', { body: { givenName: 7 } }],
  ])('answers null for %s', async (_case, document) => {
    await expect(
      unverifiedDrepName(fetcherFor(document), 'https://example.test/c'),
    ).resolves.toBeNull();
  });

  it('answers null when the anchor cannot be fetched or parsed', async () => {
    const failing = { fetch: vi.fn(() => Promise.reject(new Error('down'))) };
    const garbage = {
      fetch: vi.fn(() => Promise.resolve(Buffer.from('<html>'))),
    };
    await expect(
      unverifiedDrepName(failing, 'https://example.test/d'),
    ).resolves.toBeNull();
    await expect(
      unverifiedDrepName(garbage, 'https://example.test/e'),
    ).resolves.toBeNull();
  });

  it('shares one fetch per anchor URL', async () => {
    const fetcher = fetcherFor({ body: { givenName: 'Everstake' } });
    await Promise.all([
      unverifiedDrepName(fetcher, 'https://example.test/f'),
      unverifiedDrepName(fetcher, 'https://example.test/f'),
    ]);
    await unverifiedDrepName(fetcher, 'https://example.test/f');
    expect(fetcher.fetch).toHaveBeenCalledTimes(1);
  });
});
