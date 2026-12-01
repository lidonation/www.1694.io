import { describe, it, expect, vi } from 'vitest';
import { of, throwError } from 'rxjs';
import { blake2bHex } from 'blakejs';
import { fetchAnchor, readProposalAnchor } from './proposal-anchor';
import { ProviderDeferred } from '../blockfrost/request-budget';
vi.mock('node:dns/promises', () => ({
  lookup: vi.fn().mockResolvedValue([{ address: '8.8.8.8', family: 4 }]),
}));
const bytes = Buffer.from('{ "title": "Exact bytes" }');
const hash = blake2bHex(bytes, undefined, 32);

describe('proposal anchor trust boundary', () => {
  it.each([
    ['match', hash],
    ['mismatch', '00'.repeat(32)],
  ] as const)('records %s from reached bytes', async (check, expectedHash) => {
    const http = { get: vi.fn().mockReturnValue(of({ data: bytes })) };
    const result = await fetchAnchor(
      'https://metadata.example/anchor',
      expectedHash,
      http as any,
      {} as any,
    );
    expect(result.anchorCheck).toBe(check);
    expect(result.jsonMetadata).toEqual(
      check === 'match' ? { title: 'Exact bytes' } : null,
    );
    expect(http.get).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        maxRedirects: 0,
        maxContentLength: expect.any(Number),
        lookup: expect.any(Function),
        proxy: false,
      }),
    );
  });
  it('records unreachable only when no file was reached', async () => {
    const http = {
      get: vi.fn().mockReturnValue(throwError(() => new Error('offline'))),
    };
    expect(
      await fetchAnchor(
        'https://metadata.example/anchor',
        hash,
        http as any,
        {} as any,
      ),
    ).toMatchObject({
      anchorCheck: 'unreachable',
      jsonMetadata: null,
      error: expect.any(Object),
    });
  });
  it('retains the match result for malformed JSON', async () => {
    const raw = Buffer.from('{invalid');
    const http = { get: vi.fn().mockReturnValue(of({ data: raw })) };
    expect(
      await fetchAnchor(
        'https://metadata.example/anchor',
        blake2bHex(raw, undefined, 32),
        http as any,
        {} as any,
      ),
    ).toMatchObject({
      anchorCheck: 'match',
      jsonMetadata: null,
      error: expect.any(Object),
    });
  });
  it('does not trust Blockfrost parsed JSON in place of its original bytes', async () => {
    const provider = {
      getProposalMetadata: vi.fn().mockResolvedValue({
        url: 'https://metadata.example/a',
        hash,
        bytes: bytes.toString('hex'),
        json_metadata: { title: 'Not original' },
      }),
    };
    const http = { get: vi.fn() };
    expect(
      await readProposalAnchor(
        provider as any,
        http as any,
        'tx',
        0,
        async () => null,
      ),
    ).toMatchObject({
      anchorCheck: 'match',
      jsonMetadata: { title: 'Exact bytes' },
    });
    expect(http.get).not.toHaveBeenCalled();
  });
  it('persists mismatch rather than publishing parsed JSON when provider bytes disagree', async () => {
    const provider = {
      getProposalMetadata: vi.fn().mockResolvedValue({
        url: 'https://metadata.example/a',
        hash: '00'.repeat(32),
        bytes: bytes.toString('hex'),
        json_metadata: { title: 'Not trusted' },
      }),
    };
    expect(
      await readProposalAnchor(
        provider as any,
        {} as any,
        'tx',
        0,
        async () => null,
      ),
    ).toMatchObject({ anchorCheck: 'mismatch', jsonMetadata: null });
  });
  it('falls back to the timeline only if the endpoint has no anchor', async () => {
    const provider = {
      getProposalMetadata: vi.fn().mockRejectedValue({ status: 404 }),
    };
    const http = { get: vi.fn().mockReturnValue(of({ data: bytes })) };
    expect(
      await readProposalAnchor(
        provider as any,
        http as any,
        'tx',
        0,
        async () => ({ url: 'https://metadata.example/a', hash }),
      ),
    ).toMatchObject({ anchorCheck: 'match' });
  });
  it('propagates provider deferral without labeling an anchor unreachable', async () => {
    const error = new ProviderDeferred(
      'shared',
      'quota',
      Date.now() + 86400000,
    );
    await expect(
      fetchAnchor(
        'ipfs://cid',
        hash,
        {} as any,
        {
          getIpfsContent: async () => {
            throw error;
          },
        } as any,
      ),
    ).rejects.toBe(error);
    await expect(
      readProposalAnchor(
        {
          getProposalMetadata: async () => {
            throw error;
          },
        } as any,
        {} as any,
        'tx',
        0,
        async () => null,
      ),
    ).rejects.toBe(error);
  });
  it.each([
    'http://127.0.0.1/secret',
    'https://[::1]/secret',
    'file:///etc/passwd',
    'https://user:pass@example.com/secret',
  ])('does not send an anchor fetch to %s', async (url) => {
    const http = { get: vi.fn() };
    expect(
      (await fetchAnchor(url, hash, http as any, {} as any)).anchorCheck,
    ).toBe('unreachable');
    expect(http.get).not.toHaveBeenCalled();
  });
});
